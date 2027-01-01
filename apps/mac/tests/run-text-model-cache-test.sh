#!/bin/zsh
# Runs the legacy text-model cache eviction tests (tests/support/).
#
# The cache holds a whole book per entry, so it is bounded by the number of
# entries and by the total number of bytes. The test uses a temporary
# directory; the user's own cache is never touched.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SRC_DIR="$ROOT_DIR/Sources/EasyRead"
TESTS_DIR="$ROOT_DIR/tests"

WORKSPACE="$(mktemp -d "${TMPDIR:-/tmp}/easyread-text-model.XXXXXX")"
trap 'rm -rf "$WORKSPACE"' EXIT

echo "workspace: $WORKSPACE"

swiftc -O \
  "$TESTS_DIR/text-model-cache-test.swift" \
  "$TESTS_DIR/support/ZenTextModelStore.swift" \
  -o "$WORKSPACE/text-model-cache-test"

"$WORKSPACE/text-model-cache-test" --workspace "$WORKSPACE"
