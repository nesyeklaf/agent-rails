#!/usr/bin/env bash
# One command for everything CI checks: typecheck, the hooks typecheck when Claude Code has laid its types, and the tests.
set -euo pipefail
cd "$(dirname "$0")/.."

pnpm -s typecheck
if [ -d .claude-plugin/types ]; then
	pnpm -s typecheck:ui
else
	echo "check.sh: skip typecheck:ui (no .claude-plugin/types)" >&2
fi
pnpm -s test
