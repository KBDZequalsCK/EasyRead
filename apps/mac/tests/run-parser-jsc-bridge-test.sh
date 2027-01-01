#!/bin/zsh
# Runs the macOS shared-core parser bridge tests.
#
# The script bundles packages/core with esbuild, creates the book fixtures,
# compiles tests/parser-jsc-bridge-test.swift together with the production
# files it needs (Sources/EasyRead/{SharedCoreRuntime,SharedCoreParserBridge,
# ReaderCoreBridge,DesignTokens.generated,ReaderTheme,LibraryModels}.swift)
# and runs it.
#
# Everything happens in a temporary directory that is removed afterwards; no
# user library, keychain or network is touched.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SRC_DIR="$ROOT_DIR/Sources/EasyRead"
TESTS_DIR="$ROOT_DIR/tests"
TOOLS_DIR="$ROOT_DIR/tools"

WORKSPACE="$(mktemp -d "${TMPDIR:-/tmp}/easyread-parser-jsc.XXXXXX")"

cleanup() {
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

# ---------------------------------------------------------------------------
# 2. fixtures
# ---------------------------------------------------------------------------
echo
echo "### 2. creating the fixtures"
python3 - "$WORKSPACE/fixtures" <<'PYTHON'
import os
import struct
import sys
import zipfile

CHAPTERS = [
    ("第一章 出发", "清晨的雾气还没有散尽，他推开门走进了山谷。"),
    ("第二章 河流", "河水绕过石桥，向北流去，两岸是密密的芦苇。"),
    ("第三章 灯塔", "灯塔在夜里亮起来，一圈一圈地扫过海面。"),
]

TXT_BODY = """第一章 出发

这是一段用于验证编码的中文正文。

清晨的雾气还没有散尽，他推开门走进了山谷。

第二章 河流

河水绕过石桥，向北流去，两岸是密密的芦苇。
"""


def png(width, height, rgb):
    """A minimal, valid 8-bit RGB PNG."""
    raw = b"".join(b"\x00" + bytes(rgb) * width for _ in range(height))

    def chunk(tag, payload):
        return (struct.pack(">I", len(payload)) + tag + payload
                + struct.pack(">I", zlib_crc32(tag + payload) & 0xFFFFFFFF))

    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib_compress(raw))
            + chunk(b"IEND", b""))


def zlib_crc32(data):
    import zlib
    return zlib.crc32(data)


def zlib_compress(data):
    import zlib
    return zlib.compress(data)


CONTAINER = (
    '<?xml version="1.0" encoding="UTF-8"?>\n'
    '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">\n'
    '  <rootfiles>\n'
    '    <rootfile full-path="OEBPS/content.opf" '
    'media-type="application/oebps-package+xml"/>\n'
    '  </rootfiles>\n'
    '</container>\n'
)


def opf(extra_items="", extra_spine=""):
    items = []
    spine = []
    for index, _ in enumerate(CHAPTERS, start=1):
        items.append(
            '    <item id="ch%d" href="ch%d.xhtml" media-type="application/xhtml+xml"/>'
            % (index, index))
        spine.append('    <itemref idref="ch%d"/>' % index)
    items.append('    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>')
    items.append('    <item id="cover" href="images/cover.png" media-type="image/png"/>')
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="bookid">\n'
        '  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">\n'
        '    <dc:title>原型测试书</dc:title>\n'
        '    <dc:creator>EasyRead</dc:creator>\n'
        '    <dc:language>zh-CN</dc:language>\n'
        '    <dc:identifier id="bookid">urn:uuid:easyread-parser-jsc-test</dc:identifier>\n'
        '  </metadata>\n'
        '  <manifest>\n' + "\n".join(items) + "\n" + extra_items + '  </manifest>\n'
        '  <spine>\n' + "\n".join(spine) + "\n" + extra_spine + '  </spine>\n'
        '</package>\n'
    )


NCX = (
    '<?xml version="1.0" encoding="UTF-8"?>\n'
    '<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">\n'
    '  <head><meta name="dtb:uid" content="urn:uuid:easyread-parser-jsc-test"/></head>\n'
    '  <docTitle><text>原型测试书</text></docTitle>\n'
    '  <navMap>\n'
    + "\n".join(
        '    <navPoint id="np%d" playOrder="%d">\n'
        '      <navLabel><text>%s</text></navLabel>\n'
        '      <content src="ch%d.xhtml"/>\n'
        '    </navPoint>' % (index, index, title, index)
        for index, (title, _) in enumerate(CHAPTERS, start=1))
    + '\n  </navMap>\n'
    '</ncx>\n'
)


def chapter_html(index, title, body, extra=""):
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<html xmlns="http://www.w3.org/1999/xhtml">\n'
        '<head><title>%s</title></head>\n'
        '<body>\n'
        '  <h1>%s</h1>\n'
        '  <p>%s</p>\n'
        '  %s'
        '  <p>这是第 %d 章的第二段正文。</p>\n'
        '</body>\n</html>\n' % (title, title, body, extra, index))


def build_epub(path, malicious=False):
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("mimetype", "application/epub+zip")
        archive.writestr("META-INF/container.xml", CONTAINER)
        archive.writestr("OEBPS/content.opf", opf())
        archive.writestr("OEBPS/toc.ncx", NCX)
        archive.writestr("OEBPS/images/cover.png", png(8, 8, (32, 96, 160)))
        for index, (title, body) in enumerate(CHAPTERS, start=1):
            extra = ""
            if index == 1:
                extra = '<p><img src="images/cover.png" alt="封面"/></p>'
                if malicious:
                    extra += (
                        '<script>window.__pwned = 1;</script>'
                        '<p onclick="steal()">恶意属性</p>'
                        '<img src="x" onerror="alert(1)"/>'
                        '<a href="javascript:alert(2)">恶意链接</a>')
            archive.writestr("OEBPS/ch%d.xhtml" % index,
                             chapter_html(index, title, body, extra))


def build_epub_folder(root):
    """The same book, but unpacked like iCloud hands it out."""
    os.makedirs(os.path.join(root, "META-INF"), exist_ok=True)
    os.makedirs(os.path.join(root, "OEBPS", "images"), exist_ok=True)
    with open(os.path.join(root, "mimetype"), "w", encoding="utf-8") as handle:
        handle.write("application/epub+zip")
    with open(os.path.join(root, "META-INF", "container.xml"), "w", encoding="utf-8") as handle:
        handle.write(CONTAINER)
    with open(os.path.join(root, "OEBPS", "content.opf"), "w", encoding="utf-8") as handle:
        handle.write(opf())
    with open(os.path.join(root, "OEBPS", "toc.ncx"), "w", encoding="utf-8") as handle:
        handle.write(NCX)
    with open(os.path.join(root, "OEBPS", "images", "cover.png"), "wb") as handle:
        handle.write(png(8, 8, (32, 96, 160)))
    for index, (title, body) in enumerate(CHAPTERS, start=1):
        extra = '<p><img src="images/cover.png" alt="封面"/></p>' if index == 1 else ""
        with open(os.path.join(root, "OEBPS", "ch%d.xhtml" % index), "w", encoding="utf-8") as handle:
            handle.write(chapter_html(index, title, body, extra))


def build_txt(path):
    with open(path, "w", encoding="utf-8") as handle:
        handle.write(TXT_BODY)


def build_gbk_txt(path):
    with open(path, "wb") as handle:
        handle.write(TXT_BODY.encode("gbk"))


def build_md(path):
    with open(path, "w", encoding="utf-8") as handle:
        handle.write("# 共享内核测试\n\n"
                     "这是 **共享内核** 渲染出来的 Markdown。\n\n"
                     "- 第一项\n"
                     "- 第二项\n\n"
                     "- [ ] 未完成任务\n"
                     "- [x] 已完成任务\n\n"
                     "![远程图](https://cdn.example.com/pic.png)\n\n"
                     "![外链图](http://evil.example/pic.png)\n\n"
                     "<u>下划线文字</u>换行<br>下一行\n\n"
                     "<script>window.__mdBad = 1;</script>\n\n"
                     "> 引用一段话\n\n"
                     "```swift\nlet x = 1\n```\n")


def build_fb2(path):
    with open(path, "w", encoding="utf-8") as handle:
        handle.write(
            '<?xml version="1.0" encoding="utf-8"?>\n'
            '<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" '
            'xmlns:l="http://www.w3.org/1999/xlink">\n'
            '  <description>\n'
            '    <title-info>\n'
            '      <genre>sf</genre>\n'
            '      <author><first-name>易</first-name><last-name>读</last-name></author>\n'
            '      <book-title>测试 FB2 书名</book-title>\n'
            '      <lang>zh-cn</lang>\n'
            '    </title-info>\n'
            '  </description>\n'
            '  <body>\n'
            '    <section>\n'
            '      <title><p>第一章 出发</p></title>\n'
            '      <p>这是 FB2 的第一段正文。</p>\n'
            '      <p>这是 FB2 的第二段正文。</p>\n'
            '    </section>\n'
            '  </body>\n'
            '</FictionBook>\n')


def build_rtf(path):
    # \ansicpg936 的 RTF：正文里的中文是 GBK 字节，\u 转义写另一段中文。
    body = (
        "{\\rtf1\\ansi\\ansicpg936\\deff0"
        "{\\fonttbl{\\f0\\fnil Times New Roman;}}\r\n"
        "\\f0\\fs24 RTF 正文第一段\\par\r\n"
        "\\u20013?\\u25991?\\u26680?\\u24515?\\par\r\n"
        "}")
    with open(path, "wb") as handle:
        handle.write(body.encode("gbk"))


def build_docx(path):
    document = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">\n'
        '  <w:body>\n'
        '    <w:p><w:r><w:t>DOCX 正文第一段</w:t></w:r></w:p>\n'
        '    <w:tbl>\n'
        '      <w:tr>\n'
        '        <w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr>'
        '<w:p><w:r><w:t>合并表头单元格</w:t></w:r></w:p></w:tc>\n'
        '        <w:tc><w:tcPr><w:vMerge w:val="restart"/></w:tcPr>'
        '<w:p><w:r><w:t>纵向合并单元格</w:t></w:r></w:p></w:tc>\n'
        '      </w:tr>\n'
        '      <w:tr>\n'
        '        <w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr>'
        '<w:p><w:r><w:t>第二行左格</w:t></w:r></w:p></w:tc>\n'
        '        <w:tc><w:tcPr><w:vMerge/></w:tcPr>'
        '<w:p><w:r><w:t>第二行中格</w:t></w:r></w:p></w:tc>\n'
        '      </w:tr>\n'
        '    </w:tbl>\n'
        '    <w:p><w:r><w:t>DOCX 第二段</w:t></w:r></w:p>\n'
        '  </w:body>\n'
        '</w:document>\n'
    )
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n'
        '  <Default Extension="xml" ContentType="application/xml"/>\n'
        '  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-'
        'officedocument.wordprocessingml.document.main+xml"/>\n'
        '</Types>\n'
    )
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n'
        '  <Relationship Id="rId1" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
        'Target="word/document.xml"/>\n'
        '</Relationships>\n'
    )
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", content_types)
        archive.writestr("_rels/.rels", rels)
        archive.writestr("word/document.xml", document)


def build_anchors_epub(path):
    """Single-spine EPUB with a nested fragment NCX and an internal link."""
    opf_xml = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="bookid">\n'
        '  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">\n'
        '    <dc:title>锚点测试书</dc:title>\n'
        '    <dc:language>zh-CN</dc:language>\n'
        '    <dc:identifier id="bookid">urn:uuid:easyread-anchor-test</dc:identifier>\n'
        '  </metadata>\n'
        '  <manifest>\n'
        '    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>\n'
        '    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>\n'
        '  </manifest>\n'
        '  <spine toc="ncx">\n'
        '    <itemref idref="ch1"/>\n'
        '  </spine>\n'
        '</package>\n'
    )
    ncx = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">\n'
        '  <head><meta name="dtb:uid" content="urn:uuid:easyread-anchor-test"/></head>\n'
        '  <docTitle><text>锚点测试书</text></docTitle>\n'
        '  <navMap>\n'
        '    <navPoint id="np1" playOrder="1">\n'
        '      <navLabel><text>第一章</text></navLabel>\n'
        '      <content src="ch1.xhtml"/>\n'
        '      <navPoint id="np11" playOrder="2">\n'
        '        <navLabel><text>第一节</text></navLabel>\n'
        '        <content src="ch1.xhtml#sec1"/>\n'
        '      </navPoint>\n'
        '    </navPoint>\n'
        '  </navMap>\n'
        '</ncx>\n'
    )
    chapter = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<html xmlns="http://www.w3.org/1999/xhtml">\n'
        '<head><title>第一章</title></head>\n'
        '<body>\n'
        '  <p>章首引言段落，长度足以覆盖后续小节偏移量。</p>\n'
        '  <h2 id="sec1">第一节真实标题</h2>\n'
        '  <p>第一节的正文内容。</p>\n'
        '  <p><a href="#sec1">页内跳到第一节</a></p>\n'
        '</body>\n</html>\n'
    )
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("mimetype", "application/epub+zip")
        archive.writestr("META-INF/container.xml", CONTAINER)
        archive.writestr("OEBPS/content.opf", opf_xml)
        archive.writestr("OEBPS/toc.ncx", ncx)
        archive.writestr("OEBPS/ch1.xhtml", chapter)


target = sys.argv[1]
os.makedirs(target, exist_ok=True)
build_epub(os.path.join(target, "book.epub"))
build_epub(os.path.join(target, "malicious.epub"), malicious=True)
build_anchors_epub(os.path.join(target, "book-anchors.epub"))
build_epub_folder(os.path.join(target, "book-folder"))
build_txt(os.path.join(target, "book.txt"))
build_gbk_txt(os.path.join(target, "book-gbk.txt"))
build_md(os.path.join(target, "book.md"))
build_fb2(os.path.join(target, "book.fb2"))
build_rtf(os.path.join(target, "book.rtf"))
build_docx(os.path.join(target, "book.docx"))
with open(os.path.join(target, "broken.epub"), "w", encoding="utf-8") as handle:
    handle.write("这不是一个 EPUB 文件，只是一段文字。\n")
for name in sorted(os.listdir(target)):
    full = os.path.join(target, name)
    if os.path.isfile(full):
        print("  %s %d bytes" % (name, os.path.getsize(full)))
PYTHON

# ---------------------------------------------------------------------------
# 3. compile
# ---------------------------------------------------------------------------
echo
echo "### 3. compiling the parser bridge test"
# EXTRA_SWIFTC_FLAGS lets a developer build an instrumented binary, e.g.
#   EXTRA_SWIFTC_FLAGS="-sanitize=address" ./tests/run-parser-jsc-bridge-test.sh
swiftc -O ${EXTRA_SWIFTC_FLAGS:-} \
  "$TESTS_DIR/parser-jsc-bridge-test.swift" \
  "$SRC_DIR/SharedCoreRuntime.swift" \
  "$SRC_DIR/SharedCorePathPolicy.swift" \
  "$SRC_DIR/SharedCoreParserBridge.swift" \
  "$SRC_DIR/ReaderCoreBridge.swift" \
  "$SRC_DIR/DesignTokens.generated.swift" \
  "$SRC_DIR/ReaderTheme.swift" \
  "$SRC_DIR/LibraryModels.swift" \
  -o "$WORKSPACE/parser-jsc-bridge-test"
echo "  built $WORKSPACE/parser-jsc-bridge-test"

# ---------------------------------------------------------------------------
# 4. run
# ---------------------------------------------------------------------------
echo
echo "### 4. running the parser bridge test"
set +e
# A watchdog: a hang must never block the run forever.
(
  sleep 120
  if kill -0 "$TEST_PID" 2>/dev/null; then
    echo "watchdog: the test did not finish in 120s, killing it" >&2
    kill -9 "$TEST_PID" 2>/dev/null || true
  fi
) &
WATCH_PID=$!
"$WORKSPACE/parser-jsc-bridge-test" \
  --resources "$WORKSPACE/shared-core" \
  --fixtures "$WORKSPACE/fixtures" \
  --workspace "$WORKSPACE/workspace" &
TEST_PID=$!
wait "$TEST_PID"
STATUS=$?
kill "$WATCH_PID" 2>/dev/null || true
wait "$WATCH_PID" 2>/dev/null || true
set -e

exit $STATUS
