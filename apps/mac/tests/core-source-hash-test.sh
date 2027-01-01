#!/bin/zsh
# Checks the fingerprint of the shared kernel.
#
# The fingerprint of packages/core is computed twice: once by the bundler
# (tools/build-core-bundle.mjs) and once by the shell helper
# (tools/core-source-hash.sh), which build.sh uses when esbuild is missing.
# Both must produce the same value, otherwise a build without esbuild would
# refuse a bundle that is perfectly current.
#
# The test also proves that the helper refuses a bundle that was changed or
# that was built from a different kernel.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
CORE_DIR="$ROOT_DIR/../../packages/core"
BUNDLE_DIR="$ROOT_DIR/Contents/Resources/shared-core"

WORKSPACE="$(mktemp -d "${TMPDIR:-/tmp}/easyread-core-hash.XXXXXX")"
trap 'rm -rf "$WORKSPACE"' EXIT

echo "workspace: $WORKSPACE"

failures=0

zsh_hash="$(zsh "$ROOT_DIR/tools/core-source-hash.sh" source-hash "$CORE_DIR")"
node_hash="$(node "$ROOT_DIR/tools/build-core-bundle.mjs" --source-hash)"
if [[ "$zsh_hash" == "$node_hash" ]]; then
  echo "  ok   the shell helper and the bundler agree ($zsh_hash)"
else
  echo "  FAIL the shell helper ($zsh_hash) and the bundler ($node_hash) disagree"
  failures=$((failures + 1))
fi

# A bundle that was built from another kernel must be refused.
if zsh "$ROOT_DIR/tools/core-source-hash.sh" verify-bundle "$BUNDLE_DIR" "0000000000000000" >/dev/null 2>&1; then
  echo "  FAIL a bundle from another kernel was accepted"
  failures=$((failures + 1))
else
  echo "  ok   a bundle from another kernel is refused"
fi

# A bundle whose file was changed must be refused as well.
cp -R "$BUNDLE_DIR" "$WORKSPACE/bundle"
printf '\n// changed\n' >> "$WORKSPACE/bundle/core.js"
if zsh "$ROOT_DIR/tools/core-source-hash.sh" verify-bundle "$WORKSPACE/bundle" "$zsh_hash" >/dev/null 2>&1; then
  echo "  FAIL a changed bundle was accepted"
  failures=$((failures + 1))
else
  echo "  ok   a changed bundle is refused"
fi

# A file the manifest does not know about must be refused as well.
cp -R "$BUNDLE_DIR" "$WORKSPACE/bundle2"
printf '// leftover\n' > "$WORKSPACE/bundle2/stale.js"
if zsh "$ROOT_DIR/tools/core-source-hash.sh" verify-bundle "$WORKSPACE/bundle2" "$zsh_hash" >/dev/null 2>&1; then
  echo "  FAIL a bundle with a leftover file was accepted"
  failures=$((failures + 1))
else
  echo "  ok   a bundle with a leftover file is refused"
fi

# Local ignored files (e.g. hvigor-generated BuildProfile.ets) or README edits
# must not change the hash computed on a clean checkout.
mkdir -p "$WORKSPACE/clean-core"
cp "$CORE_DIR/Index.ts" "$WORKSPACE/clean-core/Index.ts"
cp -R "$CORE_DIR/src" "$WORKSPACE/clean-core/src"
clean_hash="$(zsh "$ROOT_DIR/tools/core-source-hash.sh" source-hash "$WORKSPACE/clean-core")"
if [[ "$clean_hash" == "$zsh_hash" ]]; then
  echo "  ok   clean checkout copy produces the same source hash"
else
  echo "  FAIL clean checkout copy hash differs ($clean_hash vs $zsh_hash)"
  failures=$((failures + 1))
fi
printf '// generated local artifact\n' > "$WORKSPACE/clean-core/BuildProfile.ets"
printf '# local notes\n' > "$WORKSPACE/clean-core/README.md"
mkdir -p "$WORKSPACE/clean-core/build/tmp"
printf 'x\n' > "$WORKSPACE/clean-core/build/tmp/o.ts"
dirty_local_hash="$(zsh "$ROOT_DIR/tools/core-source-hash.sh" source-hash "$WORKSPACE/clean-core")"
if [[ "$dirty_local_hash" == "$clean_hash" ]]; then
  echo "  ok   ignored local files do not change the source hash"
else
  echo "  FAIL ignored local files changed the source hash"
  failures=$((failures + 1))
fi
printf '// source change\n' >> "$WORKSPACE/clean-core/Index.ts"
changed_src_hash="$(zsh "$ROOT_DIR/tools/core-source-hash.sh" source-hash "$WORKSPACE/clean-core")"
if [[ "$changed_src_hash" != "$clean_hash" ]]; then
  echo "  ok   changing Index.ts changes the source hash"
else
  echo "  FAIL changing Index.ts did not change the source hash"
  failures=$((failures + 1))
fi

# The committed bundle must match the kernel. This is advisory: the kernel is
# changed by other work in the tree, and the committed bundle is rebuilt by
# the same change.
if zsh "$ROOT_DIR/tools/core-source-hash.sh" verify-bundle "$BUNDLE_DIR" "$zsh_hash" >/dev/null 2>&1; then
  echo "  ok   the committed bundle matches the kernel"
else
  echo "  note the committed bundle is older than packages/core;"
  echo "       run 'node tools/build-core-bundle.mjs' and commit the result"
fi

echo
if [[ $failures -gt 0 ]]; then
  echo "FAIL: $failures checks failed"
  exit 1
fi
echo "PASS: the kernel fingerprint is consistent"
