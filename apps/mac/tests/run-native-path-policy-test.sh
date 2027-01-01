#!/bin/zsh
# Runs the macOS native-operation path gate tests.
#
# The test proves that the shared kernel may only reach the directories the
# app owns and the paths a call declares. It needs the committed shared-core
# resources (polyfills.js, core.js, bridge.js); the kernel bundle itself is
# irrelevant for the native operations, so the committed copy is enough and
# no esbuild is required.
#
# Everything happens in a temporary directory that is removed afterwards; no
# user file, no keychain and no network outside 127.0.0.1 is touched.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SRC_DIR="$ROOT_DIR/Sources/EasyRead"
TESTS_DIR="$ROOT_DIR/tests"

WORKSPACE="$(mktemp -d "${TMPDIR:-/tmp}/easyread-path-policy.XXXXXX")"
trap 'rm -rf "$WORKSPACE"' EXIT

echo "workspace: $WORKSPACE"

swiftc -O \
  "$TESTS_DIR/native-path-policy-test.swift" \
  "$SRC_DIR/SharedCoreRuntime.swift" \
  "$SRC_DIR/SharedCorePathPolicy.swift" \
  -o "$WORKSPACE/native-path-policy-test"

"$WORKSPACE/native-path-policy-test" \
  --workspace "$WORKSPACE" \
  --resources "$ROOT_DIR/Contents/Resources/shared-core"
