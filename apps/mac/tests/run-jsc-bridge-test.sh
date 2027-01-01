#!/bin/zsh
# Runs the macOS shared-core bridge tests.
#
# The script bundles packages/core with esbuild, creates the fixtures, starts
# a local fake WebDAV server on 127.0.0.1 (random port), compiles
# tests/jsc-bridge-test.swift together with Sources/EasyRead/SharedCoreRuntime.swift
# and runs it.
#
# Everything happens in a temporary directory that is removed afterwards; no
# user library, keychain or network outside 127.0.0.1 is touched.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SRC_DIR="$ROOT_DIR/Sources/EasyRead"
TESTS_DIR="$ROOT_DIR/tests"
TOOLS_DIR="$ROOT_DIR/tools"

WORKSPACE="$(mktemp -d "${TMPDIR:-/tmp}/easyread-jsc-bridge.XXXXXX")"
SERVER_PID=""

cleanup() {
  if [[ -n "$SERVER_PID" ]] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null || true
    for _ in 1 2 3 4 5 6 7 8 9 10; do
      kill -0 "$SERVER_PID" 2>/dev/null || break
      sleep 0.1
    done
    kill -9 "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
  rm -rf "$WORKSPACE"
}
trap cleanup EXIT

echo "workspace: $WORKSPACE"

# ---------------------------------------------------------------------------
# 1. bundle the shared kernel
# ---------------------------------------------------------------------------
echo
echo "### 1. bundling packages/core"
node "$TOOLS_DIR/build-core-bundle.mjs" --out "$WORKSPACE/shared-core"

# The committed copy must match the kernel, otherwise the app bundle and the
# tests would drift apart. This is advisory: the app build always regenerates
# the bundle, so a stale committed copy must not fail the test run.
node "$TOOLS_DIR/build-core-bundle.mjs" --check || \
  echo "note: the committed Contents/Resources/shared-core bundle is out of date; ./build.sh regenerates it."

# ---------------------------------------------------------------------------
# 2. fixtures
# ---------------------------------------------------------------------------
echo
echo "### 2. creating the fixtures"
python3 - "$WORKSPACE/fixtures" <<'PYTHON'
import os
import struct
import sys
import zlib
import zipfile

CHAPTERS = [
    ("第一章 出发", "清晨的雾气还没有散尽，他推开门走进了山谷。"),
    ("第二章 河流", "河水绕过石桥，向北流去，两岸是密密的芦苇。"),
    ("第三章 灯塔", "灯塔在夜里亮起来，一圈一圈地扫过海面。"),
]


def png(width, height, rgb):
    """A minimal, valid 8-bit RGB PNG."""
    raw = b"".join(b"\x00" + bytes(rgb) * width for _ in range(height))

    def chunk(tag, payload):
        return (struct.pack(">I", len(payload)) + tag + payload
                + struct.pack(">I", zlib.crc32(tag + payload) & 0xFFFFFFFF))

    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw))
            + chunk(b"IEND", b""))


def build_epub(path):
    container = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">\n'
        '  <rootfiles>\n'
        '    <rootfile full-path="OEBPS/content.opf" '
        'media-type="application/oebps-package+xml"/>\n'
        '  </rootfiles>\n'
        '</container>\n'
    )
    items = []
    spine = []
    for index, _ in enumerate(CHAPTERS, start=1):
        items.append(
            '    <item id="ch%d" href="ch%d.xhtml" media-type="application/xhtml+xml"/>'
            % (index, index))
        spine.append('    <itemref idref="ch%d"/>' % index)
    items.append('    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>')
    items.append('    <item id="cover" href="images/cover.png" media-type="image/png"/>')
    opf = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="bookid">\n'
        '  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">\n'
        '    <dc:title>原型测试书</dc:title>\n'
        '    <dc:creator>EasyRead</dc:creator>\n'
        '    <dc:language>zh-CN</dc:language>\n'
        '    <dc:identifier id="bookid">urn:uuid:easyread-jsc-bridge-test</dc:identifier>\n'
        '  </metadata>\n'
        '  <manifest>\n' + "\n".join(items) + '\n  </manifest>\n'
        '  <spine>\n' + "\n".join(spine) + '\n  </spine>\n'
        '</package>\n'
    )
    points = []
    for index, (title, _) in enumerate(CHAPTERS, start=1):
        points.append(
            '    <navPoint id="np%d" playOrder="%d">\n'
            '      <navLabel><text>%s</text></navLabel>\n'
            '      <content src="ch%d.xhtml"/>\n'
            '    </navPoint>' % (index, index, title, index))
    ncx = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">\n'
        '  <head><meta name="dtb:uid" content="urn:uuid:easyread-jsc-bridge-test"/></head>\n'
        '  <docTitle><text>原型测试书</text></docTitle>\n'
        '  <navMap>\n' + "\n".join(points) + '\n  </navMap>\n'
        '</ncx>\n'
    )
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("mimetype", "application/epub+zip")
        archive.writestr("META-INF/container.xml", container)
        archive.writestr("OEBPS/content.opf", opf)
        archive.writestr("OEBPS/toc.ncx", ncx)
        archive.writestr("OEBPS/images/cover.png", png(8, 8, (32, 96, 160)))
        for index, (title, body) in enumerate(CHAPTERS, start=1):
            image = ('<p><img src="images/cover.png" alt="封面"/></p>'
                     if index == 1 else "")
            html = (
                '<?xml version="1.0" encoding="UTF-8"?>\n'
                '<html xmlns="http://www.w3.org/1999/xhtml">\n'
                '<head><title>%s</title></head>\n'
                '<body>\n'
                '  <h1>%s</h1>\n'
                '  <p>%s</p>\n'
                '  %s'
                '  <p>这是第 %d 章的第二段正文。</p>\n'
                '</body>\n</html>\n' % (title, title, body, image, index))
            archive.writestr("OEBPS/ch%d.xhtml" % index, html)


def build_txt(path):
    lines = []
    for title, body in CHAPTERS:
        lines.extend([title, "", body, "", "第二段内容，用来验证 TXT 解析器按空行切分段落。", ""])
    with open(path, "w", encoding="utf-8") as handle:
        handle.write("\n".join(lines))


def build_upload_txt(path):
    with open(path, "w", encoding="utf-8") as handle:
        handle.write("上传测试书\n\n第一章 上传\n\n这本小书由同步上传测试写入云端。\n")


def build_big_txt(path, target_bytes):
    paragraph = "这是一段用于性能测试的中文文本，重复很多次，用来测量共享内核在 JavaScriptCore 中的解析速度。"
    block = "\n\n".join([paragraph] * 40)
    written = 0
    with open(path, "w", encoding="utf-8") as handle:
        handle.write("第一章 大文件\n\n")
        written = 8
        while written < target_bytes:
            handle.write(block)
            handle.write("\n\n")
            written += len(block.encode("utf-8")) + 2


target = sys.argv[1]
os.makedirs(target, exist_ok=True)
build_epub(os.path.join(target, "fixture.epub"))
build_txt(os.path.join(target, "fixture.txt"))
build_upload_txt(os.path.join(target, "upload.txt"))
build_big_txt(os.path.join(target, "big.txt"), 3 * 1024 * 1024)
for name in ("fixture.epub", "fixture.txt", "upload.txt", "big.txt"):
    full = os.path.join(target, name)
    print("  %s %d bytes" % (name, os.path.getsize(full)))
PYTHON

# ---------------------------------------------------------------------------
# 3. the fake WebDAV server
# ---------------------------------------------------------------------------
echo
echo "### 3. starting the local fake WebDAV server"
mkdir -p "$WORKSPACE/dav"
cat > "$WORKSPACE/fake_dav.py" <<'PYTHON'
#!/usr/bin/env python3
"""A tiny local fake WebDAV server for the bridge tests.

Serves a directory tree over http://127.0.0.1:<port>/ and understands the
subset of WebDAV that packages/core/src/main/ets/sync/WebDavClient.ts uses:
PROPFIND (depth 0/1), GET, HEAD, PUT, MKCOL, DELETE. The path /slow answers
after a long delay so the timeout path can be tested.

Usage: fake_dav.py <root-dir> <port-file>
"""
import http.server
import os
import socketserver
import sys
import threading
import time
import urllib.parse

ROOT = os.path.abspath(sys.argv[1])
PORT_FILE = sys.argv[2]
LOG_PATH = os.path.join(os.path.dirname(ROOT), "requests.log")

_lock = threading.Lock()


def log_line(method, path, status):
    with _lock:
        with open(LOG_PATH, "a", encoding="utf-8") as handle:
            handle.write("%s %s %d\n" % (method, path, status))


def safe_join(root, url_path):
    relative = urllib.parse.unquote(url_path).lstrip("/")
    full = os.path.normpath(os.path.join(root, relative))
    if full != root and not full.startswith(root + os.sep):
        return None
    return full


class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "EasyReadFakeDav/1.0"

    def log_message(self, fmt, *args):
        pass

    def _local(self):
        return safe_join(ROOT, urllib.parse.urlsplit(self.path).path)

    def _send(self, status, body=b"", content_type="application/octet-stream", extra=None):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        for name, value in (extra or {}).items():
            self.send_header(name, value)
        self.end_headers()
        if body and self.command != "HEAD":
            self.wfile.write(body)
        log_line(self.command, self.path, status)

    def _read_body(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0:
            return b""
        return self.rfile.read(length)

    def do_PROPFIND(self):
        local = self._local()
        if local is None or not os.path.isdir(local):
            self._send(404)
            return
        depth = self.headers.get("Depth") or "1"
        self._read_body()
        base = urllib.parse.urlsplit(self.path).path
        if not base.endswith("/"):
            base += "/"
        parts = ['<?xml version="1.0" encoding="utf-8"?>',
                 '<D:multistatus xmlns:D="DAV:">']

        def add(href, is_dir):
            kind = "<D:collection/>" if is_dir else ""
            parts.append(
                "<D:response><D:href>%s</D:href><D:propstat><D:prop>"
                "<D:resourcetype>%s</D:resourcetype>"
                "<D:displayname>%s</D:displayname>"
                "</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>"
                % (href, kind, os.path.basename(href.rstrip("/"))))

        add(base, True)
        if depth != "0":
            for name in sorted(os.listdir(local)):
                child = os.path.join(local, name)
                href = urllib.parse.quote(base + name + ("/" if os.path.isdir(child) else ""))
                add(href, os.path.isdir(child))
        parts.append("</D:multistatus>")
        self._send(207, "".join(parts).encode("utf-8"), 'application/xml; charset="utf-8"')

    def do_GET(self):
        if urllib.parse.urlsplit(self.path).path.endswith("/slow"):
            time.sleep(5)
            self._send(200, b"slow")
            return
        local = self._local()
        if local is None or not os.path.isfile(local):
            self._send(404)
            return
        with open(local, "rb") as handle:
            body = handle.read()
        self._send(200, body, "application/octet-stream",
                   {"ETag": '"%d-%d"' % (int(os.path.getmtime(local)), len(body))})

    def do_HEAD(self):
        local = self._local()
        if local is None or not os.path.isfile(local):
            self._send(404)
            return
        size = os.path.getsize(local)
        self._send(200, b"", "application/octet-stream",
                   {"Content-Length": str(size),
                    "ETag": '"%d-%d"' % (int(os.path.getmtime(local)), size)})

    def do_PUT(self):
        local = self._local()
        if local is None:
            self._send(403)
            return
        body = self._read_body()
        os.makedirs(os.path.dirname(local), exist_ok=True)
        existed = os.path.isfile(local)
        with open(local, "wb") as handle:
            handle.write(body)
        self._send(204 if existed else 201, b"", "text/plain")

    def do_MKCOL(self):
        local = self._local()
        if local is None:
            self._send(403)
            return
        try:
            os.makedirs(local, exist_ok=True)
        except OSError:
            self._send(409)
            return
        self._send(201, b"", "text/plain")

    def do_DELETE(self):
        local = self._local()
        if local is None or not os.path.exists(local):
            self._send(404)
            return
        if os.path.isdir(local):
            import shutil
            shutil.rmtree(local)
        else:
            os.remove(local)
        self._send(204, b"", "text/plain")

    def do_POST(self):
        self._read_body()
        self._send(405)


class ThreadedServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def main():
    sys.stderr.write("fake_dav.py main entered\n")
    sys.stderr.flush()
    os.makedirs(ROOT, exist_ok=True)
    server = ThreadedServer(("127.0.0.1", 0), Handler)
    port = server.server_address[1]
    with open(PORT_FILE, "w", encoding="utf-8") as handle:
        handle.write(str(port))
    sys.stderr.write("fake dav listening on 127.0.0.1:%d root=%s\n" % (port, ROOT))
    sys.stderr.flush()
    server.serve_forever()


if __name__ == "__main__":
    main()
PYTHON

PORT_FILE="$WORKSPACE/port.txt"
python3 -u "$WORKSPACE/fake_dav.py" "$WORKSPACE/dav" "$PORT_FILE" 2> "$WORKSPACE/server.log" &
SERVER_PID=$!
WAIT_START=$SECONDS
while [[ ! -s "$PORT_FILE" ]]; do
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    echo "the fake server exited before writing its port" >&2
    cat "$WORKSPACE/server.log" >&2
    exit 1
  fi
  if (( SECONDS - WAIT_START >= 45 )); then
    echo "the fake server did not start within 45s" >&2
    cat "$WORKSPACE/server.log" >&2
    exit 1
  fi
  sleep 0.1
done
PORT="$(cat "$PORT_FILE")"
SERVER="http://127.0.0.1:$PORT"
echo "  listening on $SERVER (root $WORKSPACE/dav)"

# ---------------------------------------------------------------------------
# 4. compile and run
# ---------------------------------------------------------------------------
echo
echo "### 4. compiling the bridge test"
# EXTRA_SWIFTC_FLAGS lets a developer build an instrumented binary, e.g.
#   EXTRA_SWIFTC_FLAGS="-sanitize=address" ./tests/run-jsc-bridge-test.sh
swiftc -O ${EXTRA_SWIFTC_FLAGS:-} \
  "$TESTS_DIR/jsc-bridge-test.swift" \
  "$SRC_DIR/SharedCoreRuntime.swift" \
  "$SRC_DIR/SharedCorePathPolicy.swift" \
  -o "$WORKSPACE/jsc-bridge-test"
echo "  built $WORKSPACE/jsc-bridge-test"

echo
echo "### 5. running the bridge test"
set +e
# A watchdog: a hang must never block the run forever.
( sleep 120; kill -9 "$TEST_PID" 2>/dev/null ) &
WATCH_PID=$!
"$WORKSPACE/jsc-bridge-test" \
  --resources "$WORKSPACE/shared-core" \
  --workspace "$WORKSPACE/workspace" \
  --dav-root "$WORKSPACE/dav" \
  --server "$SERVER" \
  --fixtures "$WORKSPACE/fixtures" &
TEST_PID=$!
wait "$TEST_PID"
STATUS=$?
kill "$WATCH_PID" 2>/dev/null || true
set -e

echo
echo "### the fake WebDAV request log"
cat "$WORKSPACE/requests.log" 2>/dev/null || true

exit $STATUS
