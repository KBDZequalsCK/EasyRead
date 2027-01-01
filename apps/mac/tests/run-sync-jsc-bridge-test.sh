#!/bin/bash
# Runs the shared-kernel sync tests for the macOS client.
#
# The script bundles packages/core with esbuild, starts a local fake WebDAV
# server on 127.0.0.1 (random port), compiles tests/sync-jsc-bridge-test.swift
# together with the bridge and the runtime, and runs it under a watchdog.
#
# Everything happens in a temporary directory that is removed afterwards; no
# user library, no keychain and no network outside 127.0.0.1 is touched.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SRC_DIR="$ROOT_DIR/Sources/EasyRead"
TESTS_DIR="$ROOT_DIR/tests"
TOOLS_DIR="$ROOT_DIR/tools"

WORKSPACE="$(mktemp -d "${TMPDIR:-/tmp}/easyread-sync-jsc.XXXXXX")"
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

USER_NAME="tester"
PASSWORD="s3cret"

echo "workspace: $WORKSPACE"

# ---------------------------------------------------------------------------
# 1. bundle the shared kernel
# ---------------------------------------------------------------------------
echo
echo "### 1. bundling packages/core"
node "$TOOLS_DIR/build-core-bundle.mjs" --out "$WORKSPACE/shared-core"

# ---------------------------------------------------------------------------
# 2. the fake WebDAV server
# ---------------------------------------------------------------------------
echo
echo "### 2. starting the local fake WebDAV server"
mkdir -p "$WORKSPACE/dav"
printf '%s:%s' "$USER_NAME" "$PASSWORD" > "$WORKSPACE/credentials"
cat > "$WORKSPACE/fake_dav.py" <<'PYTHON'
#!/usr/bin/env python3
"""A tiny local fake WebDAV server for the sync tests.

Serves a directory tree over http://127.0.0.1:<port>/ and understands the
subset of WebDAV that packages/core/src/main/ets/sync/WebDavClient.ts uses:
PROPFIND (depth 0/1), GET, HEAD, PUT, MKCOL and DELETE.

Two extra switches make the error paths testable:

* ``credentials`` holds "user:password"; a request with a wrong Basic
  authorization header is answered with 401.
* when a file named ``slow.flag`` sits next to the served root, every request
  hangs, so the client's own request timeout has to fire.
* when a file named ``delay.flag`` sits next to the served root, the next
  request waits for the number of seconds in that file and the flag is
  removed. That gives the test a window to cancel a running pass.

Usage: fake_dav.py <root-dir> <port-file> <credentials-file>
"""
import base64
import email.utils
import http.server
import os
import socketserver
import sys
import threading
import time
import urllib.parse

ROOT = os.path.abspath(sys.argv[1])
PORT_FILE = sys.argv[2]
CREDENTIALS_FILE = sys.argv[3]
LOG_PATH = os.path.join(os.path.dirname(ROOT), "requests.log")
SLOW_FLAG = os.path.join(os.path.dirname(ROOT), "slow.flag")
DELAY_FLAG = os.path.join(os.path.dirname(ROOT), "delay.flag")

_lock = threading.Lock()

with open(CREDENTIALS_FILE, "r", encoding="utf-8") as handle:
    EXPECTED = "Basic " + base64.b64encode(handle.read().strip().encode("utf-8")).decode("ascii")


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

    def _authorized(self):
        header = self.headers.get("Authorization") or ""
        return header.strip() == EXPECTED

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

    def _maybe_delay(self):
        """Waits once, so a test can cancel the pass while it runs."""
        if not os.path.exists(DELAY_FLAG):
            return False
        try:
            with open(DELAY_FLAG, "r", encoding="utf-8") as handle:
                seconds = float(handle.read().strip() or "1")
        except (OSError, ValueError):
            seconds = 1.0
        try:
            os.remove(DELAY_FLAG)
        except OSError:
            pass
        time.sleep(seconds)
        return True

    def _maybe_hang(self):
        if os.path.exists(SLOW_FLAG):
            time.sleep(30)
            return True
        return False

    def _guard(self):
        """Answers 401/404 and the slow flag; returns True when handled."""
        if not self._authorized():
            self._read_body()
            self._send(401, b"", "text/plain", {"WWW-Authenticate": 'Basic realm="dav"'})
            return True
        if self._maybe_delay():
            pass
        elif self._maybe_hang():
            self._send(200, b"late")
            return True
        return False

    def do_PROPFIND(self):
        if self._guard():
            return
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
            modified = email.utils.formatdate(
                os.path.getmtime(os.path.join(ROOT, href.lstrip("/"))), usegmt=True)
            parts.append(
                "<D:response><D:href>%s</D:href><D:propstat><D:prop>"
                "<D:resourcetype>%s</D:resourcetype>"
                "<D:getlastmodified>%s</D:getlastmodified>"
                "<D:displayname>%s</D:displayname>"
                "</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>"
                % (href, kind, modified, os.path.basename(href.rstrip("/"))))

        add(base, True)
        if depth != "0":
            for name in sorted(os.listdir(local)):
                child = os.path.join(local, name)
                href = urllib.parse.quote(base + name + ("/" if os.path.isdir(child) else ""))
                add(href, os.path.isdir(child))
        parts.append("</D:multistatus>")
        self._send(207, "".join(parts).encode("utf-8"), 'application/xml; charset="utf-8"')

    def do_GET(self):
        if self._guard():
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
        if self._guard():
            return
        local = self._local()
        if local is None or not os.path.isfile(local):
            self._send(404)
            return
        size = os.path.getsize(local)
        self._send(200, b"", "application/octet-stream",
                   {"Content-Length": str(size),
                    "ETag": '"%d-%d"' % (int(os.path.getmtime(local)), size)})

    def do_PUT(self):
        if self._guard():
            return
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
        if self._guard():
            return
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
        if self._guard():
            return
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
python3 -u "$WORKSPACE/fake_dav.py" "$WORKSPACE/dav" "$PORT_FILE" "$WORKSPACE/credentials" \
  2> "$WORKSPACE/server.log" &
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
# 3. compile and run
# ---------------------------------------------------------------------------
echo
echo "### 3. compiling the sync bridge test"
# EXTRA_SWIFTC_FLAGS lets a developer build an instrumented binary, e.g.
#   EXTRA_SWIFTC_FLAGS="-sanitize=address" ./tests/run-sync-jsc-bridge-test.sh
swiftc -O ${EXTRA_SWIFTC_FLAGS:-} \
  "$TESTS_DIR/sync-jsc-bridge-test.swift" \
  "$SRC_DIR/SharedCoreRuntime.swift" \
  "$SRC_DIR/SharedCorePathPolicy.swift" \
  "$SRC_DIR/SharedCoreSyncBridge.swift" \
  "$SRC_DIR/ZipArchive.swift" \
  -o "$WORKSPACE/sync-jsc-bridge-test"
echo "  built $WORKSPACE/sync-jsc-bridge-test"

echo
echo "### 4. running the sync bridge test"
set +e
# A watchdog: a hang must never block the run forever.
( sleep 90; kill -9 "$TEST_PID" 2>/dev/null ) &
WATCH_PID=$!
STARTED=$SECONDS
"$WORKSPACE/sync-jsc-bridge-test" \
  --resources "$WORKSPACE/shared-core" \
  --workspace "$WORKSPACE/workspace" \
  --dav-root "$WORKSPACE/dav" \
  --server "$SERVER" \
  --user "$USER_NAME" \
  --password "$PASSWORD" &
TEST_PID=$!
wait "$TEST_PID"
STATUS=$?
kill "$WATCH_PID" 2>/dev/null || true
wait "$WATCH_PID" 2>/dev/null || true
set -e
echo "  the test ran for $((SECONDS - STARTED))s"

echo
echo "### the fake WebDAV request log"
cat "$WORKSPACE/requests.log" 2>/dev/null || true

exit $STATUS
