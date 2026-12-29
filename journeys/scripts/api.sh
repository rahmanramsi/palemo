#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
BIN="$HERE/.bin/palemo-api-journeys"
STATE="${JOURNEYS_OUT:-$HOME/.cache/palemo-journeys}"
WEBDIST="$HERE/.web-dist"; [[ "${JOURNEYS_WEB_DIST:-}" == prod ]] && WEBDIST="$ROOT/apps/web/dist"
PIDF="$HERE/.bin/api.pid"; LOG="$STATE/api-8098.log"
mkdir -p "$HERE/.bin" "$STATE"
swapdb() { sed -E 's#^(postgres(ql)?://[^/]+/)palemo_v2([?].*)?$#\1palemo_v2_journeys\3#'; }
case "${1:-status}" in
  build) (cd "$ROOT/apps/api" && go build -tags devlogin -o "$BIN" ./cmd/api) && echo "built $BIN" ;;
  web) (cd "$ROOT/apps/web" && NODE_ENV=development bun --bun vite build --mode development --outDir "$HERE/.web-dist" --emptyOutDir --logLevel warn) && echo "built $HERE/.web-dist" ;;
  start)
    [[ -x "$BIN" ]] || "$0" build
    [[ -f "$WEBDIST/index.html" ]] || "$0" web
    if [[ -f "$PIDF" ]] && kill -0 "$(cat "$PIDF")" 2>/dev/null; then echo "already running pid $(cat "$PIDF")"; exit 0; fi
    (
      set -a; source "$ROOT/apps/api/.env"; set +a
      export DATABASE_URL="$(printf '%s' "$DATABASE_URL" | swapdb)"
      export MIGRATE_DATABASE_URL="$(printf '%s' "$MIGRATE_DATABASE_URL" | swapdb)"
      case "$DATABASE_URL$MIGRATE_DATABASE_URL" in *palemo_v2_journeys*palemo_v2_journeys*) ;; *) echo "refusing: DB URL not swapped" >&2; exit 1;; esac
      export PALEMO_OBJECT_STORE_PREFIX="${JOURNEYS_OBJECT_PREFIX:-journeys}"
      export HTTP_ADDR=127.0.0.1:8098 PALEMO_PUBLIC_ORIGIN=http://localhost:8098 WEB_DIST_DIR="$WEBDIST"
      cd "$ROOT/apps/api"; nohup "$BIN" >>"$LOG" 2>&1 & echo $! >"$PIDF"
    )
    for i in $(seq 1 120); do curl -fsS -o /dev/null http://127.0.0.1:8098/readyz 2>/dev/null && { echo "api 8098 ready pid $(cat "$PIDF")"; exit 0; }; sleep 0.5; done
    echo "api 8098 not ready; see $LOG" >&2; exit 1 ;;
  stop)
    if [[ -f "$PIDF" ]]; then
      pid="$(cat "$PIDF")"; kill "$pid" 2>/dev/null || true
      for i in $(seq 1 60); do kill -0 "$pid" 2>/dev/null || break; sleep 0.25; done
      rm -f "$PIDF"; echo stopped
    else echo "not running"; fi ;;
  status) curl -fsS -o /dev/null -w 'readyz %{http_code}\n' http://127.0.0.1:8098/readyz || echo down ;;
esac
