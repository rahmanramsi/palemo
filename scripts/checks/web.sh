#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../../apps/web"
bun="${BUN:-bun}"
routes=src/routeTree.gen.ts
before="$(mktemp)"
trap 'rm -f "$before"' EXIT
cp "$routes" "$before"
"$bun" run build
if ! cmp -s "$before" "$routes"; then
	echo "$routes was stale: the build regenerated it; commit the new file" >&2
	exit 1
fi
"$bun" run bundle:check
