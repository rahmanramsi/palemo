#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
docker exec -i \
	-e POSTGRES_USER=postgres \
	-e POSTGRES_DB=palemo_dev \
	-e PALEMO_OWNER_PASSWORD=palemo_owner_dev \
	-e PALEMO_APP_PASSWORD=palemo_app_dev \
	"${PG_CONTAINER:?set PG_CONTAINER to the Postgres container}" \
	sh -s <"$root/apps/api/deploy/postgres/initdb/01-roles.sh"
