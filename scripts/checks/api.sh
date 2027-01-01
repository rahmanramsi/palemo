#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../../apps/api"
if [ -n "${TEST_DB_SKIP_UNAVAILABLE:-}" ]; then
	echo "check-api: unset TEST_DB_SKIP_UNAVAILABLE; database tests may not be skipped" >&2
	exit 1
fi
export PALEMO_TEST_OBJECT_STORE_ENDPOINT="${PALEMO_TEST_OBJECT_STORE_ENDPOINT:-http://127.0.0.1:58333}"
export PALEMO_TEST_OBJECT_STORE_REGION="${PALEMO_TEST_OBJECT_STORE_REGION:-us-east-1}"
export PALEMO_TEST_OBJECT_STORE_BUCKET="${PALEMO_TEST_OBJECT_STORE_BUCKET:-palemo-knowledge}"
export PALEMO_TEST_OBJECT_STORE_ACCESS_KEY="${PALEMO_TEST_OBJECT_STORE_ACCESS_KEY:-palemo_s3_dev}"
export PALEMO_TEST_OBJECT_STORE_SECRET_KEY="${PALEMO_TEST_OBJECT_STORE_SECRET_KEY:-palemo_s3_dev_secret}"
export PALEMO_TEST_OBJECT_STORE_CREATE_BUCKET="${PALEMO_TEST_OBJECT_STORE_CREATE_BUCKET:-true}"
if ! curl -fsS -o /dev/null --max-time 10 "$PALEMO_TEST_OBJECT_STORE_ENDPOINT/healthz"; then
	echo "check-api: no object store at $PALEMO_TEST_OBJECT_STORE_ENDPOINT; start seaweedfs from apps/api/compose.yaml" >&2
	exit 1
fi
echo "check-api: two checkouts must not test against the same Postgres at the same time"
make --no-print-directory test
TZ=UTC make --no-print-directory test-devlogin
