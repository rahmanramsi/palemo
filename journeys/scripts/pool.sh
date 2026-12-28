#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
V2="$(cd "$HERE/.." && pwd)"
C=palemo_v2_postgres
TPL=palemo_v2_journeys_tpl
BASE_PORT=8100
MAX_WORKERS=6
BIN="$HERE/.bin/palemo-api-pool"
RUNDIR="$HERE/.bin/pool"
STATE="${JOURNEYS_OUT:-/Users/vantage/.bb/thread-storage/thr_7yu9vzp8fd/journeys}"
LOGDIR="$STATE/pool"
LOCK="${JOURNEYS_LOCK:-/Users/vantage/.bb/thread-storage/thr_7yu9vzp8fd/journeys/.run.lock}"
RUNLOCK="$LOCK.active"
THREAD="${BB_THREAD_ID:-manual}"
LOCK_WAIT="${JOURNEY_LOCK_WAIT:-0}"
mkdir -p "$RUNDIR" "$LOGDIR" "$(dirname "$LOCK")"

die() { echo "pool: $*" >&2; exit 1; }
field() { [[ -f "$2" ]] && sed -n "s/^$1=//p" "$2" | head -1 || true; }
alive() { local p; for p in ${1//,/ }; do [[ "$p" =~ ^[0-9]+$ ]] && kill -0 "$p" 2>/dev/null && return 0; done; return 1; }
describe() { echo "thread $(field thread "$1"), pid $(field pid "$1"), started $(field started "$1")"; }
psql_pg() { docker exec -e PGOPTIONS=--client-min-messages=warning "$C" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
db_name() { echo "palemo_v2_journeys_$1"; }
port_of() { echo $((BASE_PORT + $1)); }
api_pids() { local f p=""; for f in "$RUNDIR"/api-*.pid; do [[ -f "$f" ]] && p="$p${p:+,}$(cat "$f")"; done; echo "$p"; }
db_exists() { [[ "$(docker exec "$C" psql -U postgres -Atc "SELECT 1 FROM pg_database WHERE datname='$1'")" == 1 ]]; }

workers_from() {
  local n="${1:-${JOURNEY_WORKERS:-4}}"
  [[ "$n" =~ ^[0-9]+$ ]] && (( n >= 1 && n <= MAX_WORKERS )) || die "workers must be 1..$MAX_WORKERS, got '$n'"
  echo "$n"
}

lock_is_live() { [[ -f "$LOCK" ]] && { alive "$(field pid "$LOCK")" || alive "$(api_pids)"; }; }
run_is_live() { [[ -f "$RUNLOCK" ]] && alive "$(field pid "$RUNLOCK")"; }

wait_for_foreign_lock() {
  local deadline=$((SECONDS + LOCK_WAIT))
  while [[ -f "$LOCK" && "$(field thread "$LOCK")" != "$THREAD" ]] && lock_is_live; do
    (( SECONDS < deadline )) || die "pool is in use ($(describe "$LOCK")); wait for 'scripts/pool.sh down' there, or set JOURNEY_LOCK_WAIT=SECONDS"
    sleep 5
  done
}

write_lock() {
  local tmp="$LOCK.$$"
  printf 'pid=%s\nthread=%s\nstarted=%s\nworkers=%s\n' "$1" "$THREAD" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$2" >"$tmp"
  mv -f "$tmp" "$LOCK"
}

take_lock() {
  wait_for_foreign_lock
  if [[ -f "$LOCK" && "$(field thread "$LOCK")" != "$THREAD" ]]; then rm -f "$LOCK"; fi
  if [[ ! -f "$LOCK" ]]; then
    ( set -o noclobber; printf 'pid=%s\nthread=%s\n' "$$" "$THREAD" >"$LOCK" ) 2>/dev/null || die "pool lock taken concurrently ($(describe "$LOCK"))"
  fi
  write_lock "$$" "$1"
}

stop_apis() {
  local f pid
  for f in "$RUNDIR"/api-*.pid; do
    [[ -f "$f" ]] || continue
    pid="$(cat "$f")"; kill "$pid" 2>/dev/null || true
    for _ in $(seq 1 60); do kill -0 "$pid" 2>/dev/null || break; sleep 0.25; done
    rm -f "$f"
  done
}

drop_db() {
  psql_pg -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='$1' AND pid<>pg_backend_pid()" >/dev/null
  psql_pg -c "DROP DATABASE IF EXISTS $1"
}

prepare_template() {
  if [[ "${1:-}" == fresh ]] || ! db_exists "$TPL"; then
    JOURNEYS_DB="$TPL" JOURNEYS_SKIP_OBJECTS=1 "$HERE/scripts/reset-db.sh"
  else
    ( set -a; source "$V2/api/.env"; set +a
      url="$(printf '%s' "$MIGRATE_DATABASE_URL" | sed -E 's#^(postgres(ql)?://[^/]+/)palemo_v2([?].*)?$#\1'"$TPL"'\3#')"
      case "$url" in */"$TPL"|*/"$TPL"\?*) ;; *) echo "refusing: migrate URL not swapped" >&2; exit 1;; esac
      cd "$V2/api"; ./.bin/migrate -path db/migrations -database "$url" up 2>&1 | sed -E 's#://[^@]*@#://***@#g' )
  fi
  psql_pg -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='$TPL' AND pid<>pg_backend_pid()" >/dev/null
}

clone_db() {
  local db; db="$(db_name "$1")"
  drop_db "$db"
  psql_pg -c "CREATE DATABASE $db TEMPLATE $TPL OWNER palemo_owner" \
    -c "REVOKE ALL ON DATABASE $db FROM PUBLIC" -c "GRANT CONNECT, TEMPORARY ON DATABASE $db TO palemo_app"
  psql_pg -d "$db" -c "ANALYZE"
}

seed_objects() {
  ( set -a; source "$V2/api/.env"; set +a
    JOURNEYS_DB="$TPL" JOURNEYS_OBJECT_PREFIX="journeys/w$1" bun "$HERE/scripts/seed-objects.ts" )
}

start_api() {
  local i="$1" port db webdist="$RUNDIR/web"
  port="$(port_of "$i")"; db="$(db_name "$i")"
  if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then die "port $port is already in use"; fi
  (
    set -a; source "$V2/api/.env"; set +a
    swap() { sed -E 's#^(postgres(ql)?://[^/]+/)palemo_v2([?].*)?$#\1'"$db"'\3#'; }
    export DATABASE_URL="$(printf '%s' "$DATABASE_URL" | swap)"
    export MIGRATE_DATABASE_URL="$(printf '%s' "$MIGRATE_DATABASE_URL" | swap)"
    case "$DATABASE_URL" in */"$db"|*/"$db"\?*) ;; *) echo "refusing: DB URL not swapped" >&2; exit 1;; esac
    case "$MIGRATE_DATABASE_URL" in */"$db"|*/"$db"\?*) ;; *) echo "refusing: DB URL not swapped" >&2; exit 1;; esac
    export PALEMO_OBJECT_STORE_PREFIX="journeys/w$i"
    export DB_MAX_CONNS="${POOL_DB_MAX_CONNS:-6}"
    export HTTP_ADDR="127.0.0.1:$port" PALEMO_PUBLIC_ORIGIN="http://localhost:$port" WEB_DIST_DIR="$webdist"
    cd "$V2/api"; nohup "$BIN" >>"$LOGDIR/api-$port.log" 2>&1 & echo $! >"$RUNDIR/api-$i.pid"
  )
}

wait_ready() {
  local i port
  for (( i = 0; i < $1; i++ )); do
    port="$(port_of "$i")"
    for _ in $(seq 1 120); do curl -fsS -o /dev/null "http://127.0.0.1:$port/readyz" 2>/dev/null && continue 2; sleep 0.5; done
    die "api $port not ready; see $LOGDIR/api-$port.log"
  done
}

cmd_up() {
  local n fresh=""
  for a in "$@"; do case "$a" in --fresh-tpl) fresh=fresh ;; *) n="$a" ;; esac; done
  n="$(workers_from "${n:-}")"
  run_is_live && die "a journey run is active ($(describe "$RUNLOCK")); wait for it to finish"
  take_lock "$n"
  stop_apis
  (cd "$V2/api" && go build -tags devlogin -o "$BIN" ./cmd/api)
  local src="$HERE/.web-dist"; [[ "${JOURNEYS_WEB_DIST:-}" == prod ]] && src="$V2/web/dist"
  [[ -f "$src/index.html" ]] || "$HERE/scripts/api.sh" web
  rsync -a --delete "$src/" "$RUNDIR/web/"
  prepare_template "$fresh"
  local i pids=()
  for (( i = 0; i < MAX_WORKERS; i++ )); do
    if (( i < n )); then clone_db "$i"; else drop_db "$(db_name "$i")"; fi
  done
  for (( i = 0; i < n; i++ )); do seed_objects "$i" & pids+=($!); done
  for p in "${pids[@]}"; do wait "$p" || die "object seeding failed"; done
  for (( i = 0; i < n; i++ )); do start_api "$i"; done
  wait_ready "$n"
  write_lock "$(api_pids)" "$n"
  echo "pool up: $n workers on ports $BASE_PORT-$((BASE_PORT + n - 1)), databases $(db_name 0)..$(db_name $((n - 1))), logs $LOGDIR"
}

cmd_down() {
  local force="" all=""
  for a in "$@"; do case "$a" in --force) force=1 ;; --all) all=1 ;; esac; done
  if [[ -z "$force" ]]; then
    [[ -f "$LOCK" && "$(field thread "$LOCK")" != "$THREAD" ]] && lock_is_live && die "pool belongs to another run ($(describe "$LOCK")); use --force only if that run is gone"
    run_is_live && die "a journey run is active ($(describe "$RUNLOCK")); wait for it to finish"
  fi
  stop_apis
  local i
  for (( i = 0; i < MAX_WORKERS; i++ )); do drop_db "$(db_name "$i")"; done
  [[ -n "$all" ]] && drop_db "$TPL"
  rm -f "$LOCK" "$RUNLOCK"
  echo "pool down"
}

cmd_status() {
  if [[ -f "$LOCK" ]]; then
    echo "lock: $(describe "$LOCK"), workers $(field workers "$LOCK")$(lock_is_live || echo ' (stale)')"
  else echo "lock: none"; fi
  if [[ -f "$RUNLOCK" ]]; then echo "run: $(describe "$RUNLOCK")$(run_is_live || echo ' (stale)')"; else echo "run: none"; fi
  local i port
  for (( i = 0; i < MAX_WORKERS; i++ )); do
    port="$(port_of "$i")"
    if curl -fsS -o /dev/null "http://127.0.0.1:$port/readyz" 2>/dev/null; then echo "w$i: $port ready, $(db_name "$i")"
    elif db_exists "$(db_name "$i")"; then echo "w$i: $port down, $(db_name "$i") exists"; fi
  done
  db_exists "$TPL" && echo "template: $TPL" || echo "template: none"
}

cmd_run() {
  [[ "${1:-}" == -- ]] && shift
  if ! [[ -f "$LOCK" && "$(field thread "$LOCK")" == "$THREAD" ]] || ! lock_is_live; then cmd_up; fi
  export JOURNEY_WORKERS="$(field workers "$LOCK")"
  cd "$HERE" && exec npx playwright test "$@"
}

case "${1:-status}" in
  up) shift; cmd_up "$@" ;;
  down) shift; cmd_down "$@" ;;
  status) cmd_status ;;
  run) shift; cmd_run "$@" ;;
  *) die "usage: pool.sh up [N] [--fresh-tpl] | down [--all] [--force] | status | run [-- PLAYWRIGHT_ARGS]" ;;
esac
