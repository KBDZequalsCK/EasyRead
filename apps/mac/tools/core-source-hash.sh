#!/bin/zsh
# core-source-hash.sh — the fingerprint of the shared kernel (packages/core).
#
# The hash covers every source file below packages/core: the sorted relative
# path and the SHA-256 of the content of each file. The same value is written
# into Contents/Resources/shared-core/manifest.json, so a build can tell
# whether the committed bundle still matches the kernel.
#
# The value is computed the same way in `tools/build-core-bundle.mjs`, so the
# script and the bundler always agree; `tests/core-source-hash-test.sh`
# checks that.
#
# Usage:
#   core-source-hash.sh source-hash <packages/core dir>   # print the hash
#   core-source-hash.sh verify-bundle <bundle dir> <hash> # check a bundle
#
# Sourced by build.sh, so the functions are used directly there.

# Every source file below the kernel, with its content digest.
#
# Build artifacts and installed dependencies are not part of the source tree:
# `build/`, `dist/`, `coverage/` and `node_modules/` are ignored by git, and
# they change whenever somebody builds the kernel.
core_source_entries() {
  local core_dir="$1"
  (
    cd "$core_dir" || exit 1
    find . -type f \
      -not -path "*/node_modules/*" \
      -not -path "*/build/*" \
      -not -path "*/dist/*" \
      -not -path "*/coverage/*" \
      -not -name "node_modules" \
      -not -name "build" \
      -not -name "dist" \
      -not -name "coverage" \
      -not -name ".*" \
      | sed 's|^\./||' \
      | LC_ALL=C sort \
      | while IFS= read -r rel; do
          printf '%s %s\n' "$rel" "$(shasum -a 256 "$rel" | cut -d' ' -f1)"
        done
  )
}

# The aggregate hash of the kernel's source tree.
core_source_hash() {
  local core_dir="$1"
  local payload
  payload="$(core_source_entries "$core_dir")" || return 1
  local file
  file="$(mktemp -t easyread-core-hash)"
  if [[ -z "$payload" ]]; then
    : > "$file"
  else
    print -r -- "$payload" > "$file"
  fi
  local result
  result="$(shasum -a 256 "$file" | cut -d' ' -f1)"
  rm -f "$file"
  print -r -- "$result"
}

# Reads one field out of the bundle manifest.
core_manifest_field() {
  local manifest="$1"
  local field="$2"
  [[ -f "$manifest" ]] || return 1
  sed -n "s/.*\"$field\"[[:space:]]*:[[:space:]]*\"\([0-9a-f]*\)\".*/\1/p" "$manifest" | head -1
}

# The digest the manifest records for one file of the bundle.
core_manifest_file_hash() {
  local manifest="$1"
  local name="$2"
  [[ -f "$manifest" ]] || return 1
  awk -v name="$name" '
    index($0, "\"" name "\"") > 0 { found = 1 }
    found && /"sha256"/ {
      gsub(/.*"sha256"[[:space:]]*:[[:space:]]*"/, "")
      gsub(/".*/, "")
      print
      exit
    }
  ' "$manifest"
}

# Checks a committed bundle against the kernel it was built from.
#
# Refuses the bundle when the manifest does not exist, when it records a
# different source hash, when one of its files is missing or changed, or when
# it holds a file the manifest does not know about.
core_verify_bundle() {
  local bundle_dir="$1"
  local expected_hash="$2"
  local manifest="$bundle_dir/manifest.json"

  if [[ ! -f "$manifest" ]]; then
    print -u2 -- "error: the committed shared-core bundle has no manifest.json ($bundle_dir)."
    return 1
  fi

  local recorded
  recorded="$(core_manifest_field "$manifest" coreSourceSha256)"
  if [[ -z "$recorded" ]]; then
    print -u2 -- "error: the committed shared-core bundle records no coreSourceSha256."
    print -u2 -- "       Rebuild it with 'node tools/build-core-bundle.mjs'."
    return 1
  fi
  if [[ "$recorded" != "$expected_hash" ]]; then
    print -u2 -- "error: the committed shared-core bundle is older than packages/core."
    print -u2 -- "       bundle: $recorded"
    print -u2 -- "       source: $expected_hash"
    print -u2 -- "       Rebuild it with 'node tools/build-core-bundle.mjs' (needs esbuild)."
    return 1
  fi

  # Every file the manifest lists must exist with the recorded digest.
  local name
  local bad=0
  for name in core.js bridge.js polyfills.js; do
    if [[ ! -f "$bundle_dir/$name" ]]; then
      print -u2 -- "error: the committed shared-core bundle is missing $name."
      bad=1
      continue
    fi
    local want="" have=""
    want="$(core_manifest_file_hash "$manifest" "$name")"
    have="$(shasum -a 256 "$bundle_dir/$name" | cut -d' ' -f1)"
    if [[ -z "$want" ]]; then
      print -u2 -- "error: the committed shared-core bundle records no digest for $name."
      bad=1
    elif [[ "$want" != "$have" ]]; then
      print -u2 -- "error: $name in the committed shared-core bundle does not match its manifest."
      bad=1
    fi
  done

  # A file the manifest does not know about is a leftover from an older build.
  local extra
  for extra in "$bundle_dir"/*; do
    [[ -f "$extra" ]] || continue
    name="${extra:t}"
    [[ "$name" == "manifest.json" ]] && continue
    if ! grep -q "\"$name\"" "$manifest"; then
      print -u2 -- "error: the committed shared-core bundle holds an unexpected file: $name"
      bad=1
    fi
  done

  [[ $bad -eq 0 ]] || return 1
  return 0
}

# Standalone use. `ZSH_ARGZERO` names the script that was executed, so it
# differs from `%N` when this file is sourced by build.sh.
if [[ "${ZSH_ARGZERO:-}" == "${(%):-%N}" ]]; then
  case "${1:-}" in
    source-hash)
      core_source_hash "${2:?usage: core-source-hash.sh source-hash <core dir>}"
      ;;
    verify-bundle)
      core_verify_bundle "${2:?usage: core-source-hash.sh verify-bundle <bundle dir> <hash>}" "${3:?}"
      ;;
    *)
      print -u2 -- "usage: core-source-hash.sh source-hash <core dir> | verify-bundle <bundle dir> <hash>"
      exit 2
      ;;
  esac
fi
