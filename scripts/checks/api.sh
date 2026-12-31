#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../../apps/api"
if [ -n "${TEST_DB_SKIP_UNAVAILABLE:-}" ]; then
	echo "check-api: unset TEST_DB_SKIP_UNAVAILABLE; database tests may not be skipped" >&2
	exit 1
fi
echo "check-api: two checkouts must not test against the same Postgres at the same time"
make --no-print-directory test
make --no-print-directory test-devlogin
