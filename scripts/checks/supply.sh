#!/usr/bin/env bash
set -uo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root" || exit 2
bun="${BUN:-bun}"
export OSV_SCANNER_LOCAL_DB_CACHE_DIRECTORY="${OSV_SCANNER_LOCAL_DB_CACHE_DIRECTORY:-$root/.bin/osv-db}"
mkdir -p "$OSV_SCANNER_LOCAL_DB_CACHE_DIRECTORY"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

osv_scan() {
	.bin/osv-scanner scan source --lockfile "$1" --all-packages --format json "${@:3}" >"$2" 2>"$2.err"
	[ $? -le 1 ]
}

vulnerabilities() {
	local scope="$1" lockfile="$2" report="$work/$1.json"
	if [ "$osv_api" = down ] || ! osv_scan "$lockfile" "$report"; then
		echo "$scope: api.osv.dev is unreachable; using the downloadable database"
		osv_scan "$lockfile" "$report" --offline-vulnerabilities --download-offline-databases || {
			tail -n 3 "$report.err"
			return 1
		}
	fi
	"$bun" scripts/checks/findings.ts osv "$scope" "$report"
}

vulnerabilities_and_licences() {
	local failed=0
	vulnerabilities "$@" || failed=1
	"$bun" scripts/checks/licences.ts "$1" "$work/$1.json" || failed=1
	return "$failed"
}

vulnerable_go() { make --no-print-directory -C apps/api vuln; }
workflow_commits() {
	local pins action commit tag tags failed=0
	pins="$(sed -nE 's/.*uses: +([^@ ]+)@([0-9a-f]{40}) +# +(v[0-9.]+)$/\1 \2 \3/p' .github/workflows/*.yml | sort -u)"
	[ -n "$pins" ] || {
		echo "no pinned action found"
		return 1
	}
	while read -r action commit tag; do
		tags="$(git ls-remote "https://github.com/$(cut -d/ -f1,2 <<<"$action")" "refs/tags/$tag" "refs/tags/$tag^{}" </dev/null)"
		if ! grep -q "^$commit" <<<"$tags"; then
			echo "$action: $commit is not the commit of $tag"
			failed=1
		fi
	done <<<"$pins"
	[ "$failed" -eq 0 ] || return 1
	if [ -n "${GH_TOKEN:-}" ]; then
		.bin/zizmor --no-progress .github/workflows
	elif [ "${CI:-}" = true ]; then
		echo "GH_TOKEN is empty; known vulnerabilities of actions cannot be checked"
		return 1
	else
		echo "DILEWATI: known vulnerabilities of actions are checked in CI, or locally with GH_TOKEN"
	fi
}
history_secrets() { "$bun" scripts/checks/secrets.ts history; }

names=(govulncheck osv-api osv-api-tools osv-web osv-journeys secrets-history workflow-commits exceptions)
if [ $# -gt 0 ]; then
	for name in "$@"; do
		[[ " ${names[*]} " == *" $name "* ]] || {
			echo "unknown check: $name; available: ${names[*]}" >&2
			exit 2
		}
	done
	names=("$@")
fi
record() {
	local name="$1"
	shift
	[[ " ${names[*]} " == *" $name "* ]] || return 0
	"$@" >"$work/$name.log" 2>&1
	echo $? >"$work/$name.status"
}
one_download_at_a_time() {
	osv_api=up
	curl -s -o /dev/null --max-time 8 https://api.osv.dev/ || osv_api=down
	record osv-api vulnerabilities_and_licences api go.mod:apps/api/go.mod
	record osv-api-tools vulnerabilities api-tools go.mod:apps/api/tools.mod
	record osv-web vulnerabilities_and_licences web apps/web/bun.lock
	record osv-journeys vulnerabilities_and_licences journeys journeys/bun.lock
}
one_download_at_a_time &
record govulncheck vulnerable_go &
record secrets-history history_secrets &
record workflow-commits workflow_commits &
record exceptions "$bun" scripts/checks/findings.ts expiry &
wait

failed=0
for name in "${names[@]}"; do
	if [ "$(cat "$work/$name.status" 2>/dev/null)" = 0 ]; then
		echo "LOLOS    $name"
		grep -E 'unreachable|DILEWATI' "$work/$name.log" | sed 's/^/  /'
	else
		echo "GAGAL    $name"
		sed 's/^/  /' "$work/$name.log"
		failed=1
	fi
done
exit "$failed"
