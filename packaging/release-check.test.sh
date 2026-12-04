#!/usr/bin/env bash
# Tests packaging/release-check.sh against throwaway git repositories. Run: packaging/release-check.test.sh
set -uo pipefail
script="$(cd "$(dirname "$0")" && pwd)/release-check.sh"
fails=0

new_repo() { # a repo with VERSION $1 and a CHANGELOG with the entries given as further arguments
  dir="$(mktemp -d)"; cd "$dir"
  git init -q -b main . && git config user.email t@t && git config user.name t
  echo "$1" > VERSION; shift
  { echo "# Changelog"; for v in "$@"; do printf '\n## [%s]\n\n- change\n' "$v"; done; } > CHANGELOG.md
  git add -A && git commit -q -m first
}
bump() { echo "$1" > VERSION; printf '\n## [%s]\n' "$1" >> CHANGELOG.md; git add -A; git commit -q -m "bump $1"; }
run() { # run the script with a fresh output file; prints the result lines
  : > out; EVENT_NAME="${EVENT:-push}" BEFORE="${BEFORE:-}" SHA=HEAD GITHUB_OUTPUT="$PWD/out" "$script" > log 2>&1; code=$?
}
expect() { # name, expected publish value (or "error")
  if [ "$2" = error ]; then
    if [ "$code" -ne 0 ]; then echo "ok   $1"; else echo "FAIL $1: expected an error, got $(cat out)"; fails=$((fails+1)); fi
  elif [ "$code" -eq 0 ] && grep -qx "publish=$2" out; then echo "ok   $1"
  else echo "FAIL $1: expected publish=$2, exit $code: $(cat out) $(cat log)"; fails=$((fails+1)); fi
}

new_repo 0.4.1 0.4.1; first=$(git rev-parse HEAD)
echo x > other; git add -A; git commit -q -m other
BEFORE=$first run; expect "VERSION unchanged: no release" false

bump 0.4.2
BEFORE=$first run; expect "VERSION bumped, no tag yet: release" true
grep -qx "tag=v0.4.2" out && echo "ok   tag is v0.4.2" || { echo "FAIL tag output: $(cat out)"; fails=$((fails+1)); }

git tag -a v0.4.2 -m x
BEFORE=$first run; expect "VERSION bumped but the tag exists: no release" false

new_repo 0.4.1 0.4.1; first=$(git rev-parse HEAD)
echo 0.4.2 > VERSION; git add -A; git commit -q -m "bump without a changelog entry"
BEFORE=$first run; expect "no CHANGELOG entry: error" error

new_repo 0.4.1 0.4.1; first=$(git rev-parse HEAD)
bump 0.5; BEFORE=$first run; expect "not X.Y.Z: error" error

new_repo 0.4.1 0.4.1
EVENT=workflow_dispatch BEFORE= run; expect "run by hand with a missing tag: release" true
git tag -a v0.4.1 -m x; EVENT=workflow_dispatch run; expect "run by hand, tag exists: no release" false

new_repo 0.4.1 0.4.1
BEFORE=0000000000000000000000000000000000000000 run; expect "first push (before is all zeros): release" true

new_repo 0.4.1 0.4.1
BEFORE=1111111111111111111111111111111111111111 run; expect "before unknown after a force push: release if no tag" true

[ "$fails" -eq 0 ] && echo "all passed" || { echo "$fails failed"; exit 1; }
