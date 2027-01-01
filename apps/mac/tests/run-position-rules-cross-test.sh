#!/bin/zsh
# Runs the position rules cross-check against the shared kernel.
#
# Compares the production CorePositionBridge (Swift -> JSC -> core SyncRules /
# ZenTextLocator / BridgeSyncPosition) against direct core calls, and also runs
# the long-standing test-only Swift reference comparison
# (tests/support/ZenPositionRules.swift). Uses the committed shared-core
# resources; no esbuild is required.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SRC_DIR="$ROOT_DIR/Sources/EasyRead"
TESTS_DIR="$ROOT_DIR/tests"

WORKSPACE="$(mktemp -d "${TMPDIR:-/tmp}/easyread-position-rules.XXXXXX")"
trap 'rm -rf "$WORKSPACE"' EXIT

echo "workspace: $WORKSPACE"

swiftc -O \
  "$TESTS_DIR/position-rules-cross-test.swift" \
  "$TESTS_DIR/support/ZenPositionRules.swift" \
  "$SRC_DIR/SharedCoreRuntime.swift" \
  "$SRC_DIR/SharedCorePathPolicy.swift" \
  "$SRC_DIR/ReaderCoreBridge.swift" \
  -o "$WORKSPACE/position-rules-cross-test"

"$WORKSPACE/position-rules-cross-test" \
  --resources "$ROOT_DIR/Contents/Resources/shared-core" \
  --workspace "$WORKSPACE" &
TEST_PID=$!
( sleep 90; kill -9 "$TEST_PID" 2>/dev/null || true ) &
WATCH_PID=$!
STATUS=0
wait "$TEST_PID" || STATUS=$?
kill "$WATCH_PID" 2>/dev/null || true
wait "$WATCH_PID" 2>/dev/null || true
exit "$STATUS"
