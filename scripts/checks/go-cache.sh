#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../../apps/api"

download() {
	local attempt
	for attempt in 1 2 3; do
		go list -deps "$@" >/dev/null && return 0
		[ "$attempt" -lt 3 ] || break
		echo "go-cache: downloading modules failed, attempt $attempt of 3; trying again" >&2
		sleep $((attempt * 10))
	done
	echo "go-cache: modules could not be loaded" >&2
	return 1
}

download -test ./...
download -modfile=tools.mod tool
[ "${1:-}" != modules ] || exit 0
go build -modfile=tools.mod tool
go list -export -deps -test ./... >/dev/null
