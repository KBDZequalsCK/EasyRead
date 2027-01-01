#!/bin/zsh
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
BUILD_DIR="$ROOT_DIR/build"
STAGE_APP_DIR="$BUILD_DIR/EasyRead.app"
OUTPUT_DIR="$ROOT_DIR/outputs"
APP_DIR="$OUTPUT_DIR/EasyRead.app"
CONTENTS_DIR="$STAGE_APP_DIR/Contents"
EXECUTABLE_NAME="EasyRead"
ICON_SOURCE="$ROOT_DIR/Resources/AppIcon.png"
ICONSET_DIR="$BUILD_DIR/AppIcon.iconset"

# universal (default) | arm64 | x86_64
ARCH="${ARCH:-universal}"
case "$ARCH" in
  x86_64|arm64|universal) ;;
  *)
    echo "Unsupported ARCH: $ARCH (expected x86_64, arm64, or universal)" >&2
    exit 1
    ;;
esac

# Compile every Swift source in Sources/EasyRead automatically (zsh sorted glob
# with (N) null_glob), so new or split files never need manual list edits.
SOURCES=("$ROOT_DIR"/Sources/EasyRead/*.swift(N))
if (( ${#SOURCES[@]} == 0 )); then
  echo "No Swift sources found in $ROOT_DIR/Sources/EasyRead" >&2
  exit 1
fi

build_slice() {
  local slice_arch="$1"
  local output="$2"
  swiftc \
    -O \
    -target "${slice_arch}-apple-macos12.0" \
    -framework AppKit \
    -framework PDFKit \
    -framework WebKit \
    -framework JavaScriptCore \
    "${SOURCES[@]}" \
    -o "$output"
}

BUILD_OK=0
cleanup_build() {
  rm -rf "$BUILD_DIR"
  if (( BUILD_OK == 0 )); then
    # Never leave a half-built, unsigned or unverified app bundle behind.
    rm -rf "$APP_DIR"
  fi
}
trap cleanup_build EXIT
trap 'exit 130' INT TERM HUP

rm -rf "$BUILD_DIR" "$APP_DIR"
mkdir -p "$CONTENTS_DIR/MacOS" "$CONTENTS_DIR/Resources" "$OUTPUT_DIR"

# The shared kernel (packages/core) runs inside JavaScriptCore. It is bundled
# into a single JavaScript file and shipped in Contents/Resources/shared-core
# next to the polyfills and the Swift <-> JavaScript bridge.
SHARED_CORE_DIR="$CONTENTS_DIR/Resources/shared-core"
BUNDLED_FALLBACK_DIR="$ROOT_DIR/Contents/Resources/shared-core"
CORE_DIR="$ROOT_DIR/../../packages/core"
if command -v node >/dev/null 2>&1 && node "$ROOT_DIR/tools/build-core-bundle.mjs" --out "$SHARED_CORE_DIR" 2>/dev/null; then
  :
else
  # Clean CI runners may not have esbuild installed; use the committed bundle.
  # The committed bundle must still match the kernel, otherwise the app would
  # ship a kernel that is older than the sources it was built from.
  source "$ROOT_DIR/tools/core-source-hash.sh"
  if [[ ! -f "$BUNDLED_FALLBACK_DIR/core.js" ]]; then
    echo "shared-core bundle missing (esbuild unavailable and no fallback in $BUNDLED_FALLBACK_DIR)" >&2
    exit 1
  fi
  SOURCE_HASH="$(core_source_hash "$CORE_DIR")"
  if ! core_verify_bundle "$BUNDLED_FALLBACK_DIR" "$SOURCE_HASH"; then
    echo "error: the committed shared-core bundle does not match packages/core." >&2
    echo "       Install esbuild and run 'node tools/build-core-bundle.mjs', then commit the result." >&2
    exit 1
  fi
  echo "note: esbuild unavailable; using the committed shared-core bundle (kernel fingerprint verified)."
  mkdir -p "$SHARED_CORE_DIR"
  cp "$BUNDLED_FALLBACK_DIR/"*.js "$SHARED_CORE_DIR/"
  cp "$BUNDLED_FALLBACK_DIR/manifest.json" "$SHARED_CORE_DIR/" 2>/dev/null || true
fi

EXECUTABLE="$CONTENTS_DIR/MacOS/$EXECUTABLE_NAME"
if [[ "$ARCH" == "universal" ]]; then
  X86_BINARY="$BUILD_DIR/$EXECUTABLE_NAME-x86_64"
  ARM_BINARY="$BUILD_DIR/$EXECUTABLE_NAME-arm64"
  build_slice x86_64 "$X86_BINARY"
  build_slice arm64 "$ARM_BINARY"
  lipo -create "$X86_BINARY" "$ARM_BINARY" -output "$EXECUTABLE"
else
  build_slice "$ARCH" "$EXECUTABLE"
fi

cp "$ROOT_DIR/Info.plist" "$CONTENTS_DIR/Info.plist"
if [[ -f "$ICON_SOURCE" ]]; then
  mkdir -p "$ICONSET_DIR"
  for size in 16 32 128 256 512; do
    sips -z "$size" "$size" "$ICON_SOURCE" --out "$ICONSET_DIR/icon_${size}x${size}.png" >/dev/null
    sips -z "$((size * 2))" "$((size * 2))" "$ICON_SOURCE" --out "$ICONSET_DIR/icon_${size}x${size}@2x.png" >/dev/null
  done
  iconutil -c icns "$ICONSET_DIR" -o "$CONTENTS_DIR/Resources/AppIcon.icns"
fi
chmod +x "$EXECUTABLE"
ditto "$STAGE_APP_DIR" "$APP_DIR"

# Signing strategy:
# - Local development builds (CODESIGN_IDENTITY unset or empty) ad-hoc sign the
#   whole bundle for every architecture (x86_64 included, so Intel slices run
#   under Rosetta on Apple Silicon). Ad-hoc cdhash changes across rebuilds, so
#   KeychainStore keeps its open development ACL only for ad-hoc/unsigned dev
#   builds and a rebuild can prompt once for the saved WebDAV password.
# - Formal Developer ID builds set CODESIGN_IDENTITY (for example
#   "Developer ID Application: Name (TEAMID)") and receive hardened runtime and
#   a secure timestamp; KeychainStore then writes a restricted self-only ACL.
if [[ -n "${CODESIGN_IDENTITY:-}" ]]; then
  codesign --force --options runtime --timestamp --sign "$CODESIGN_IDENTITY" "$APP_DIR"
else
  codesign --force --sign - --timestamp=none "$APP_DIR"
fi
codesign --verify --strict --verbose=2 "$APP_DIR"
if lipo -archs "$APP_DIR/Contents/MacOS/$EXECUTABLE_NAME" | grep -q "arm64"; then
  codesign --verify --strict --arch arm64 "$APP_DIR"
fi

rm -rf "$BUILD_DIR"
BUILD_OK=1

echo "Built ($ARCH): $APP_DIR"
file "$APP_DIR/Contents/MacOS/$EXECUTABLE_NAME"
lipo -archs "$APP_DIR/Contents/MacOS/$EXECUTABLE_NAME"
