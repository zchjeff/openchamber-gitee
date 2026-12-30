#!/usr/bin/env bash
# Recreates the local @openchamber/sdk workspace shims (they live under
# node_modules/, which is gitignored). The shims re-export the reference
# OpenChamber checkout at ../openchamber (override with OPENCHAMBER_REF).
# Run `bun install` in each extension first so the other devDependencies exist.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REF="${OPENCHAMBER_REF:-$ROOT/../openchamber}"

if [[ ! -f "$REF/packages/sdk/src/service-providers.ts" ]]; then
  echo "OpenChamber reference checkout not found at $REF (set OPENCHAMBER_REF)" >&2
  exit 1
fi

TRACKER_SHIM="$ROOT/gitee-tracker/node_modules/@openchamber/sdk"
SCM_SHIM="$ROOT/gitee-scm/node_modules/@openchamber/sdk"
TEAM_SHIM="$ROOT/team-studio/node_modules/@openchamber/sdk"
mkdir -p "$TRACKER_SHIM" "$SCM_SHIM" "$TEAM_SHIM"

cat > "$TRACKER_SHIM/index.ts" <<'EOF'
// Build-time shim: resolves @openchamber/sdk to the reference checkout's
// zod-free runtime modules (tracker/source-control provider contract,
// service host and guest host bridge). The bundlers inline these.
export * from '../../../../../openchamber/packages/sdk/src/service-providers.ts';
export * from '../../../../../openchamber/packages/sdk/src/service-host.ts';
export * from '../../../../../openchamber/packages/sdk/src/host.ts';
EOF
cat > "$TRACKER_SHIM/ui.ts" <<'EOF'
// Build-time shim for @openchamber/sdk/ui (theme helpers only).
export { applyHostReady, applyHostTheme } from '../../../../../openchamber/packages/sdk/src/ui/theme.ts';
export type { ThemeRoot } from '../../../../../openchamber/packages/sdk/src/ui/theme.ts';
EOF
cat > "$TRACKER_SHIM/package.json" <<'EOF'
{
  "name": "@openchamber/sdk",
  "version": "2.8.2",
  "private": true,
  "type": "module",
  "main": "./index.ts",
  "exports": {
    ".": "./index.ts",
    "./ui": "./ui.ts"
  }
}
EOF

cat > "$SCM_SHIM/index.ts" <<'EOF'
// Build-time shim: resolves @openchamber/sdk to the reference checkout's
// zod-free runtime module. The bundler inlines this into service/main.js.
export * from '../../../../../openchamber/packages/sdk/src/service-providers.ts';
EOF
cat > "$SCM_SHIM/package.json" <<'EOF'
{
  "name": "@openchamber/sdk",
  "version": "2.8.2",
  "private": true,
  "type": "module",
  "main": "./index.ts",
  "exports": {
    ".": "./index.ts"
  }
}
EOF

cat > "$TEAM_SHIM/index.ts" <<'EOF'
// Build-time shim: resolves @openchamber/sdk to the reference checkout's
// zod-free runtime modules (guest host bridge). The bundler inlines these
// into panel/main.js.
export * from '../../../../../openchamber/packages/sdk/src/service-providers.ts';
export * from '../../../../../openchamber/packages/sdk/src/service-host.ts';
export * from '../../../../../openchamber/packages/sdk/src/host.ts';
EOF
cat > "$TEAM_SHIM/ui.ts" <<'EOF'
// Build-time shim for @openchamber/sdk/ui (theme helpers only).
export { applyHostReady, applyHostTheme } from '../../../../../openchamber/packages/sdk/src/ui/theme.ts';
export type { ThemeRoot } from '../../../../../openchamber/packages/sdk/src/ui/theme.ts';
EOF
cat > "$TEAM_SHIM/package.json" <<'EOF'
{
  "name": "@openchamber/sdk",
  "version": "2.8.2",
  "private": true,
  "type": "module",
  "main": "./index.ts",
  "exports": {
    ".": "./index.ts",
    "./ui": "./ui.ts"
  }
}
EOF

echo "SDK shims ready under gitee-tracker/, gitee-scm/ and team-studio/node_modules/@openchamber/sdk -> $REF"
