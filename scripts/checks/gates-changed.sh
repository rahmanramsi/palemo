#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../.."
base="${GATES_BASE:-origin/v2}"
gates=(.github scripts Makefile .gitleaks.toml Dockerfile compose.production.yaml apps/api/Makefile
	apps/api/cmd/migrationlint apps/web/bundle-budget.json)

if ! git rev-parse --verify --quiet "$base^{commit}" >/dev/null; then
	echo "base $base not found; proving every gate"
elif git diff --quiet "$base...HEAD" -- "${gates[@]}"; then
	echo "no gate changed since $base"
	exit 0
fi
scripts/install-tools.sh bun
make install
make check-red
