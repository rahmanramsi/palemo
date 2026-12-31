#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
docker compose -f "$root/apps/api/compose.yaml" up -d --wait seaweedfs
cat >>"${GITHUB_ENV:?this script writes to GITHUB_ENV}" <<'ENV'
PALEMO_TEST_OBJECT_STORE_ENDPOINT=http://127.0.0.1:58333
PALEMO_TEST_OBJECT_STORE_REGION=us-east-1
PALEMO_TEST_OBJECT_STORE_BUCKET=palemo-knowledge
PALEMO_TEST_OBJECT_STORE_ACCESS_KEY=palemo_s3_dev
PALEMO_TEST_OBJECT_STORE_SECRET_KEY=palemo_s3_dev_secret
PALEMO_TEST_OBJECT_STORE_CREATE_BUCKET=true
ENV
