#!/bin/zsh
# Runs the macOS client against the shared protocol vectors.
#
# The vectors live in packages/spec/fixtures/ and are the same ones every
# platform is validated against. See packages/spec/PROTOCOL.md.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SPEC_DIR="$ROOT_DIR/../../packages/spec/fixtures"
SRC_DIR="$ROOT_DIR/Sources/EasyRead"
SUPPORT_DIR="$ROOT_DIR/tests/support"
BIN_DIR="$(mktemp -d)"
trap 'rm -rf "$BIN_DIR"' EXIT

export EASYREAD_SHARED_CORE_PATH="$ROOT_DIR/Contents/Resources/shared-core"

swiftc -O "$ROOT_DIR/tests/protocol-vectors-test.swift" -o "$BIN_DIR/protocol-vectors-test"
"$BIN_DIR/protocol-vectors-test" "$SPEC_DIR"

swiftc -O "$ROOT_DIR/tests/deletion-vectors-test.swift" \
  "$SUPPORT_DIR/DeletionRule.swift" \
  -o "$BIN_DIR/deletion-vectors-test"
"$BIN_DIR/deletion-vectors-test" "$SPEC_DIR"

swiftc -O "$ROOT_DIR/tests/sync-rules-vectors-test.swift" \
  "$SUPPORT_DIR/ZenPositionRules.swift" \
  "$SUPPORT_DIR/DeletionRule.swift" \
  "$SRC_DIR/SharedCoreRuntime.swift" \
  "$SRC_DIR/SharedCorePathPolicy.swift" \
  "$SRC_DIR/ReaderCoreBridge.swift" \
  -o "$BIN_DIR/sync-rules-vectors-test"
"$BIN_DIR/sync-rules-vectors-test" "$SPEC_DIR" &
TEST_PID=$!
( sleep 120; kill -9 "$TEST_PID" 2>/dev/null || true ) &
WATCH_PID=$!
STATUS=0
wait "$TEST_PID" || STATUS=$?
kill "$WATCH_PID" 2>/dev/null || true
wait "$WATCH_PID" 2>/dev/null || true
if (( STATUS != 0 )); then exit "$STATUS"; fi

swiftc -O "$ROOT_DIR/tests/webdav-path-test.swift" \
  "$SUPPORT_DIR/WebDavPathRule.swift" \
  -o "$BIN_DIR/webdav-path-test"
"$BIN_DIR/webdav-path-test"

swiftc -O "$ROOT_DIR/tests/canonical-vectors-test.swift" \
  "$SUPPORT_DIR/CanonicalJSON.swift" \
  -o "$BIN_DIR/canonical-vectors-test"
"$BIN_DIR/canonical-vectors-test" "$SPEC_DIR"

swiftc -O "$ROOT_DIR/tests/sync-policy-test.swift" \
  "$SUPPORT_DIR/DeletionRule.swift" \
  "$SUPPORT_DIR/ZenPositionRules.swift" \
  "$SUPPORT_DIR/ZenSyncPolicy.swift" \
  "$SUPPORT_DIR/ZenSnapshotRules.swift" \
  "$SUPPORT_DIR/CanonicalJSON.swift" \
  -o "$BIN_DIR/sync-policy-test"
"$BIN_DIR/sync-policy-test" "$SPEC_DIR"

swiftc -O "$ROOT_DIR/tests/library-file-store-test.swift" \
  "$SRC_DIR/LibraryModels.swift" \
  "$SRC_DIR/LibraryFileStore.swift" \
  -o "$BIN_DIR/library-file-store-test"
"$BIN_DIR/library-file-store-test" "$SPEC_DIR"

swiftc -O "$ROOT_DIR/tests/zip-safety-test.swift" \
  "$SRC_DIR/ZipArchive.swift" \
  -o "$BIN_DIR/zip-safety-test"
"$BIN_DIR/zip-safety-test" "$SPEC_DIR"

swiftc -O "$ROOT_DIR/tests/reader-security-test.swift" \
  "$SRC_DIR/SharedCoreRuntime.swift" \
  "$SRC_DIR/SharedCorePathPolicy.swift" \
  "$SRC_DIR/ReaderCoreBridge.swift" \
  -o "$BIN_DIR/reader-security-test"
"$BIN_DIR/reader-security-test" --resources "$EASYREAD_SHARED_CORE_PATH" &
TEST_PID=$!
( sleep 90; kill -9 "$TEST_PID" 2>/dev/null || true ) &
WATCH_PID=$!
STATUS=0
wait "$TEST_PID" || STATUS=$?
kill "$WATCH_PID" 2>/dev/null || true
wait "$WATCH_PID" 2>/dev/null || true
if (( STATUS != 0 )); then exit "$STATUS"; fi

node "$ROOT_DIR/tests/reader-script-test.mjs"

# The gate that limits the shared kernel to the app's own directories, the
# base64 polyfill that carries every book over the bridge, the text model
# cache and the fingerprint of the kernel.
"$ROOT_DIR/tests/run-native-path-policy-test.sh"
"$ROOT_DIR/tests/run-base64-test.sh"
"$ROOT_DIR/tests/run-text-model-cache-test.sh"
"$ROOT_DIR/tests/run-position-rules-cross-test.sh"
"$ROOT_DIR/tests/core-source-hash-test.sh"

swiftc -O "$ROOT_DIR/tests/privacy-policy-test.swift" \
  "$SRC_DIR/PrivacyPolicyText.generated.swift" \
  "$SRC_DIR/PrivacyPolicyFormatter.swift" \
  -o "$BIN_DIR/privacy-policy-test"
"$BIN_DIR/privacy-policy-test" "$(cd "$ROOT_DIR/../.." && pwd)"

"$ROOT_DIR/tests/run-jsc-bridge-test.sh"
"$ROOT_DIR/tests/run-parser-jsc-bridge-test.sh"
"$ROOT_DIR/tests/run-sync-jsc-bridge-test.sh"
