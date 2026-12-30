#!/usr/bin/env bash
# One-shot build + typecheck + test + package for both Gitee extensions,
# followed by bundle/manifest artifact checks.
#
# Usage: scripts/build-all.sh [all|build|test|package]   (default: all)
# Requires: Bun >= 1.4, Node.js >= 20, and the OpenChamber reference checkout
# next to this repo (../openchamber, or set OPENCHAMBER_REF=/path/to/openchamber).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REF="${OPENCHAMBER_REF:-$ROOT/../openchamber}"
MODE="${1:-all}"

case "$MODE" in
  all|build|test|package) ;;
  *) echo "usage: $0 [all|build|test|package]" >&2; exit 2 ;;
esac

step() { printf '\n==> %s\n' "$*"; }
fail() { echo "FAIL: $*" >&2; exit 1; }
require_cmd() {
  command -v "$1" >/dev/null 2>&1 || fail "missing required command: $1"
}

require_cmd bun
require_cmd node
if [[ "$MODE" == "all" || "$MODE" == "build" || "$MODE" == "test" ]]; then
  [[ -f "$REF/packages/sdk/scripts/bundle-guest.ts" ]] || fail \
    "OpenChamber reference checkout not found at $REF (clone openchamber next to this repo or set OPENCHAMBER_REF)"
  if [[ ! -f "$ROOT/gitee-tracker/node_modules/@openchamber/sdk/index.ts" || ! -f "$ROOT/gitee-scm/node_modules/@openchamber/sdk/index.ts" || ! -f "$ROOT/team-studio/node_modules/@openchamber/sdk/index.ts" ]]; then
    step "recreate @openchamber/sdk workspace shims"
    OPENCHAMBER_REF="$REF" bash "$ROOT/scripts/setup-shims.sh"
  fi
fi

run_in() {
  local dir="$1"; shift
  (cd "$ROOT/$dir" && "$@")
}

if [[ "$MODE" == "all" || "$MODE" == "build" ]]; then
  step "gitee-tracker: build (service + workflow panel)"
  run_in gitee-tracker bun run build
  step "gitee-scm: build"
  run_in gitee-scm bun run build
  step "team-studio: build (Bot Studio panel)"
  run_in team-studio bun run build
fi

if [[ "$MODE" == "all" || "$MODE" == "build" ]]; then
  step "gitee-scm: typecheck"
  run_in gitee-scm bun run typecheck
fi

if [[ "$MODE" == "all" || "$MODE" == "test" ]]; then
  step "gitee-tracker: test (fake Gitee v5 forge)"
  run_in gitee-tracker bun test test/
  step "gitee-scm: test (fake Gitee v5 forge)"
  run_in gitee-scm bun test test/
  step "team-studio: test (Bot Studio panel + roster logic)"
  run_in team-studio bun test test/
fi

if [[ "$MODE" == "all" || "$MODE" == "package" ]]; then
  step "gitee-tracker: package -> dist/gitee-tracker"
  run_in gitee-tracker bun run package
  step "gitee-scm: package -> dist/gitee-scm"
  run_in gitee-scm bun run package
  step "team-studio: package -> dist/team-studio"
  run_in team-studio bun run package
fi

if [[ "$MODE" == "all" || "$MODE" == "package" ]]; then
  step "verify packaged artifacts"
  for f in \
    gitee-tracker/dist/gitee-tracker/package.json \
    gitee-tracker/dist/gitee-tracker/service/main.js \
    gitee-tracker/dist/gitee-tracker/panel/index.html \
    gitee-tracker/dist/gitee-tracker/panel/main.js \
    gitee-tracker/dist/gitee-tracker/README.md \
    gitee-scm/dist/gitee-scm/package.json \
    gitee-scm/dist/gitee-scm/service/main.js \
    gitee-scm/dist/gitee-scm/README.md \
    team-studio/dist/team-studio/package.json \
    team-studio/dist/team-studio/panel/index.html \
    team-studio/dist/team-studio/panel/main.js \
    team-studio/dist/team-studio/README.md; do
    [[ -s "$ROOT/$f" ]] || fail "missing or empty packaged file: $f"
  done
  cmp -s "$ROOT/gitee-tracker/service/main.js" "$ROOT/gitee-tracker/dist/gitee-tracker/service/main.js" \
    || fail "dist gitee-tracker service/main.js differs from source build"
  cmp -s "$ROOT/gitee-tracker/panel/main.js" "$ROOT/gitee-tracker/dist/gitee-tracker/panel/main.js" \
    || fail "dist gitee-tracker panel/main.js differs from source build"
  cmp -s "$ROOT/gitee-scm/service/main.js" "$ROOT/gitee-scm/dist/gitee-scm/service/main.js" \
    || fail "dist gitee-scm service/main.js differs from source build"
  cmp -s "$ROOT/team-studio/panel/main.js" "$ROOT/team-studio/dist/team-studio/panel/main.js" \
    || fail "dist team-studio panel/main.js differs from source build"
  bash "$ROOT/scripts/check-consistency.sh"
  echo "Artifacts OK: dist/gitee-tracker, dist/gitee-scm, dist/team-studio"
fi

step "done ($MODE)"
