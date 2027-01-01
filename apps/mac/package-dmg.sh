#!/bin/zsh
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_DIR="$ROOT_DIR/outputs/EasyRead.app"
OUTPUT_DIR="$ROOT_DIR/outputs"
EXECUTABLE="$APP_DIR/Contents/MacOS/EasyRead"
STAGE_ROOT="${TMPDIR:-/tmp}"
STAGE_DIR="$(mktemp -d "$STAGE_ROOT/easyread-dmg.XXXXXX")"
DMG_PATH=""
DMG_OK=0

cleanup() {
  rm -rf "$STAGE_DIR"
  if (( DMG_OK == 0 )) && [[ -n "$DMG_PATH" ]]; then
    # Remove a partial or unverified DMG left by an interrupted/failed package run.
    rm -f "$DMG_PATH"
  fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP

if [[ ! -x "$EXECUTABLE" ]]; then
  echo "Missing app bundle: $APP_DIR" >&2
  echo "Run ./build.sh first." >&2
  exit 1
fi

ARCHS="$(lipo -archs "$EXECUTABLE")"
if [[ "$ARCHS" == *x86_64* && "$ARCHS" == *arm64* ]]; then
  ARCH_LABEL="Universal"
  BASE_DMG_NAME="EasyRead-Mac-Universal.dmg"
  VOLUME_NAME="EasyRead Universal"
elif [[ "$ARCHS" == *arm64* ]]; then
  ARCH_LABEL="ARM64"
  BASE_DMG_NAME="EasyRead-Mac-ARM64.dmg"
  VOLUME_NAME="EasyRead ARM64"
elif [[ "$ARCHS" == *x86_64* ]]; then
  ARCH_LABEL="Intel"
  BASE_DMG_NAME="EasyRead-Mac-Intel.dmg"
  VOLUME_NAME="EasyRead Intel"
else
  echo "Unsupported executable architecture: $ARCHS" >&2
  exit 1
fi

# Optional version argument: ./package-dmg.sh 0.9.6 or VERSION=0.9.6 ./package-dmg.sh
VERSION="${1:-${VERSION:-}}"
if [[ -n "$VERSION" ]]; then
  DMG_PATH="$OUTPUT_DIR/EasyRead-Mac-${VERSION}-${ARCH_LABEL}.dmg"
else
  DMG_PATH="$OUTPUT_DIR/$BASE_DMG_NAME"
fi

# Optional formal signing + notarization.
# Without CODESIGN_IDENTITY the existing ad-hoc app bundle is packaged as-is.
# With CODESIGN_IDENTITY, re-sign the app bundle with hardened runtime + secure
# timestamp, then sign the DMG itself.
notary_profile="${NOTARYTOOL_KEYCHAIN_PROFILE:-}"
notary_apple_id="${APPLE_ID:-}"
notary_team_id="${APPLE_TEAM_ID:-}"
notary_password="${APPLE_APP_SPECIFIC_PASSWORD:-}"

has_notary_creds=false
if [[ -n "$notary_profile" ]]; then
  has_notary_creds=true
elif [[ -n "$notary_apple_id" && -n "$notary_team_id" && -n "$notary_password" ]]; then
  has_notary_creds=true
fi

if [[ -n "${CODESIGN_IDENTITY:-}" ]]; then
  codesign --force --options runtime --timestamp --sign "$CODESIGN_IDENTITY" "$APP_DIR"
  codesign --verify --strict "$APP_DIR"
else
  codesign --verify --strict "$APP_DIR" || {
    echo "App bundle failed signature verification: $APP_DIR" >&2
    exit 1
  }
fi

mkdir -p "$OUTPUT_DIR"
ditto "$APP_DIR" "$STAGE_DIR/EasyRead.app"
ln -s /Applications "$STAGE_DIR/应用程序"
cp "$ROOT_DIR/DMG_README.txt" "$STAGE_DIR/使用说明.txt"

rm -f "$DMG_PATH"
hdiutil create \
  -volname "$VOLUME_NAME" \
  -srcfolder "$STAGE_DIR" \
  -format UDZO \
  -ov \
  "$DMG_PATH" >/dev/null

if [[ -n "${CODESIGN_IDENTITY:-}" ]]; then
  codesign --force --sign "$CODESIGN_IDENTITY" --timestamp "$DMG_PATH"
  codesign --verify --strict "$DMG_PATH"

  if [[ "$has_notary_creds" == true ]]; then
    echo "Submitting DMG for notarization (notarytool --wait)..."
    if [[ -n "$notary_profile" ]]; then
      xcrun notarytool submit "$DMG_PATH" \
        --keychain-profile "$notary_profile" \
        --wait
    else
      xcrun notarytool submit "$DMG_PATH" \
        --apple-id "$notary_apple_id" \
        --team-id "$notary_team_id" \
        --password "$notary_password" \
        --wait
    fi
    xcrun stapler staple "$DMG_PATH"
    # Also attach a ticket to the unpacked local .app copy when available.
    xcrun stapler staple "$APP_DIR" >/dev/null 2>&1 || true
  else
    echo "No notarization credentials set; skipped notarization (DMG is Developer ID signed)."
  fi
else
  if [[ "$has_notary_creds" == true ]]; then
    echo "Note: notarization credentials are set but CODESIGN_IDENTITY is empty; skipped notarization of ad-hoc build." >&2
  else
    echo "No Developer ID identity / notarization credentials set; produced ad-hoc DMG without notarization."
  fi
fi

echo "Created ($ARCH_LABEL): $DMG_PATH"
file "$DMG_PATH"
DMG_OK=1
