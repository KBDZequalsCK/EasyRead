#!/bin/zsh
# Runs the base64 polyfill tests for the macOS client.
#
# The polyfill of tools/shared-core/polyfills.js decodes every book that
# travels over the bridge, so the decoder has to be fast and it has to
# produce the same bytes as the reference implementation. The test needs the
# committed shared-core resources; the kernel bundle itself is not used, so
# no esbuild is required.
#
# Everything happens in a temporary directory that is removed afterwards.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SRC_DIR="$ROOT_DIR/Sources/EasyRead"
TESTS_DIR="$ROOT_DIR/tests"

WORKSPACE="$(mktemp -d "${TMPDIR:-/tmp}/easyread-base64.XXXXXX")"
trap 'rm -rf "$WORKSPACE"' EXIT

echo "workspace: $WORKSPACE"

swiftc -O \
  "$TESTS_DIR/base64-test.swift" \
  "$SRC_DIR/SharedCoreRuntime.swift" \
  "$SRC_DIR/SharedCorePathPolicy.swift" \
  -o "$WORKSPACE/base64-test"

"$WORKSPACE/base64-test" --resources "$ROOT_DIR/Contents/Resources/shared-core"
