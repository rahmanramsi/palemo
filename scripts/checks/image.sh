#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root"
bun="${BUN:-bun}"
project="palemo_check_image"
work="$(mktemp -d)"
env_file="$work/production.env"
compose() { .bin/docker-compose -p "$project" -f compose.production.yaml --env-file "$env_file" "$@"; }
cleanup() {
	status=$?
	if [ "$status" -ne 0 ] && [ -f "$env_file" ]; then compose logs --tail 40 || true; fi
	if [ -f "$env_file" ]; then compose down -v --rmi local --remove-orphans --timeout 20 >/dev/null 2>&1 || true; fi
	rm -rf "$work"
	exit "$status"
}
trap cleanup EXIT

if [ -n "$(docker volume ls -q --filter "label=com.docker.compose.project=$project")" ]; then
	echo "check-image: volumes of project $project already exist; remove them first" >&2
	exit 1
fi

hex() { openssl rand -hex "$1"; }
cat >"$env_file" <<ENV
PALEMO_PUBLIC_ORIGIN=https://palemo.example.com
TRUSTED_PROXY_CIDRS=127.0.0.1/32
POSTGRES_PASSWORD=$(hex 32)
PALEMO_OWNER_PASSWORD=$(hex 32)
PALEMO_APP_PASSWORD=$(hex 32)
PALEMO_SECRET_KEYS=check:$(openssl rand -base64 32)
PALEMO_OBJECT_STORE_ACCESS_KEY=$(hex 16)
PALEMO_OBJECT_STORE_SECRET_KEY=$(hex 32)
ENV

echo "== build"
compose build

echo "== scan"
images="$("$bun" scripts/checks/hardening.ts images)"
cache="${TRIVY_CACHE_DIR:-$root/.bin/trivy-cache}"
for attempt in 1 2 3; do
	.bin/trivy image --download-db-only --quiet --cache-dir "$cache" && break
	[ "$attempt" -lt 3 ] || exit 1
	sleep 5
done
scan_failed=0
while read -r scope image source; do
	image="${image/#build:/$project-}"
	.bin/trivy image --image-src "$source" --cache-dir "$cache" --skip-db-update --scanners vuln \
		--severity HIGH,CRITICAL --quiet --format json --output "$work/$scope.json" "$image" </dev/null
	"$bun" scripts/checks/findings.ts trivy "$scope" "$work/$scope.json" || scan_failed=1
done <<<"$images"
[ "$scan_failed" -eq 0 ] || exit 1

ready() { compose exec -T palemo wget -q -O /dev/null http://127.0.0.1:8081/readyz; }
version() { compose exec -T postgres psql -XAtq -U postgres -d palemo_v2 -c 'SELECT version, dirty FROM schema_migrations'; }

echo "== start from empty volumes"
compose up -d --wait --wait-timeout 180 palemo
ready
first="$(version)"
newest="$(find apps/api/db/migrations -name '*.up.sql' -exec basename {} \; | sort | tail -n 1 | cut -d_ -f1)"
[ "$first" = "$((10#$newest))|f" ] || {
	echo "check-image: database is at $first, expected version $((10#$newest))" >&2
	exit 1
}

echo "== start again on the same volumes"
compose down --timeout 45
compose up -d --wait --wait-timeout 180 palemo
ready
[ "$(version)" = "$first" ] || {
	echo "check-image: the migration version changed on the second start" >&2
	exit 1
}
[[ "$(compose logs migrate)" == *"no change"* ]] || {
	echo "check-image: the second migration run changed something" >&2
	exit 1
}
echo "== restore a backup"
sql() { compose exec -T postgres psql -XAtq -v ON_ERROR_STOP=1 -U postgres -d palemo_v2; }
sql <<'SQL'
SET session_replication_role = replica;
INSERT INTO tenants (id, name) VALUES ('00000000-0000-4000-8000-000000000001', 'Restore check');
INSERT INTO sessions (token_hash, tenant_id, user_id, expires_at, idle_expires_at)
VALUES (decode(repeat('ab', 32), 'hex'), '00000000-0000-4000-8000-000000000001', gen_random_uuid(),
	now() + interval '1 day', now() + interval '1 day');
INSERT INTO oidc_login_states (state_hash, binding_hash, return_to, expires_at)
VALUES (decode(repeat('ab', 32), 'hex'), decode(repeat('ab', 32), 'hex'), '/', now() + interval '1 day');
SQL
compose exec -T postgres pg_dump -Fc --no-acl --no-owner -U postgres -d palemo_v2 >"$work/backup"
compose stop --timeout 45 palemo
sql <<<"SET session_replication_role = replica; DELETE FROM sessions; DELETE FROM tenants;"
compose exec -T postgres palemo-restore-database --replace-all-data <"$work/backup"
restored="$(sql <<'SQL'
SELECT (SELECT count(*) FROM tenants), (SELECT count(*) FROM sessions), (SELECT count(*) FROM oidc_login_states);
SQL
)"
[ "$restored" = "1|0|0" ] || {
	echo "check-image: after a restore tenants|sessions|login states is $restored, expected 1|0|0" >&2
	exit 1
}
[ -z "$(compose exec -T postgres find /var/lib/postgresql -maxdepth 1 -name 'palemo-restore.*')" ] || {
	echo "check-image: the restore left its working files behind" >&2
	exit 1
}
compose up -d --wait --wait-timeout 180 palemo
ready
echo "check-image: built, scanned, started twice at migration $first, restored a backup"
