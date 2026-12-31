#!/bin/zsh
# Runs the macOS client against the shared protocol vectors.
#
# The vectors live in packages/spec/fixtures/ and are the same ones every
# platform is validated against. See packages/spec/PROTOCOL.md.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SPEC_DIR="$ROOT_DIR/../../packages/spec/fixtures"
SRC_DIR="$ROOT_DIR/Sources/EasyRead"
BIN_DIR="$(mktemp -d)"
trap 'rm -rf "$BIN_DIR"' EXIT

swiftc -O "$ROOT_DIR/tests/protocol-vectors-test.swift" -o "$BIN_DIR/protocol-vectors-test"
"$BIN_DIR/protocol-vectors-test" "$SPEC_DIR"

swiftc -O "$ROOT_DIR/tests/deletion-vectors-test.swift" \
  "$SRC_DIR/DeletionRule.swift" \
  -o "$BIN_DIR/deletion-vectors-test"
"$BIN_DIR/deletion-vectors-test" "$SPEC_DIR"

swiftc -O "$ROOT_DIR/tests/sync-rules-vectors-test.swift" \
  "$SRC_DIR/ZenPositionRules.swift" \
  "$SRC_DIR/DeletionRule.swift" \
  -o "$BIN_DIR/sync-rules-vectors-test"
"$BIN_DIR/sync-rules-vectors-test" "$SPEC_DIR"

swiftc -O "$ROOT_DIR/tests/canonical-vectors-test.swift" \
  "$SRC_DIR/CanonicalJSON.swift" \
  -o "$BIN_DIR/canonical-vectors-test"
"$BIN_DIR/canonical-vectors-test" "$SPEC_DIR"

swiftc -O "$ROOT_DIR/tests/sync-policy-test.swift" \
  "$SRC_DIR/DeletionRule.swift" \
  "$SRC_DIR/ZenPositionRules.swift" \
  "$SRC_DIR/ZenSyncPolicy.swift" \
  "$SRC_DIR/ZenSnapshotRules.swift" \
  "$SRC_DIR/CanonicalJSON.swift" \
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
  "$SRC_DIR/ReaderHtmlSanitizer.swift" \
  -o "$BIN_DIR/reader-security-test"
"$BIN_DIR/reader-security-test" "$SPEC_DIR"

node "$ROOT_DIR/tests/reader-script-test.mjs"

swiftc -O "$ROOT_DIR/tests/privacy-policy-test.swift" \
  "$SRC_DIR/PrivacyPolicyText.generated.swift" \
  "$SRC_DIR/PrivacyPolicyFormatter.swift" \
  -o "$BIN_DIR/privacy-policy-test"
"$BIN_DIR/privacy-policy-test" "$(cd "$ROOT_DIR/../.." && pwd)"
