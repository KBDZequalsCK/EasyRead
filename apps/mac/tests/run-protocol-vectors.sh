#!/bin/zsh
# Runs the macOS client against the shared protocol vectors.
#
# The vectors live in packages/spec/fixtures/ and are the same ones every
# platform is validated against. See packages/spec/PROTOCOL.md.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SPEC_DIR="$ROOT_DIR/../../packages/spec/fixtures"
BIN_DIR="$(mktemp -d)"
trap 'rm -rf "$BIN_DIR"' EXIT

swiftc -O "$ROOT_DIR/tests/protocol-vectors-test.swift" -o "$BIN_DIR/protocol-vectors-test"
"$BIN_DIR/protocol-vectors-test" "$SPEC_DIR"

swiftc -O "$ROOT_DIR/tests/deletion-vectors-test.swift" \
  "$ROOT_DIR/Sources/EasyRead/DeletionRule.swift" \
  -o "$BIN_DIR/deletion-vectors-test"
"$BIN_DIR/deletion-vectors-test" "$SPEC_DIR"

swiftc -O "$ROOT_DIR/tests/sync-rules-vectors-test.swift" \
  "$ROOT_DIR/Sources/EasyRead/ZenPositionRules.swift" \
  "$ROOT_DIR/Sources/EasyRead/DeletionRule.swift" \
  -o "$BIN_DIR/sync-rules-vectors-test"
"$BIN_DIR/sync-rules-vectors-test" "$SPEC_DIR"
