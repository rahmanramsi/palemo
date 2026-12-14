# Palemo v2 API

Go rewrite of the Palemo API. Decisions live in [PLAN.md](PLAN.md); technical background in
[research/go-best-practices.md](research/go-best-practices.md). Security/performance rules:
`specs/05-security-performance-standards.md`.

## Quick start (local)

```sh
make db-up          # Postgres 18 on 127.0.0.1:55432 (compose project palemo_v2). Port 5432 is the legacy DB — never use it.
make tools          # pinned tools: golangci-lint binary + migrate CLI into .bin/
make migrate-up     # apply db/migrations as palemo_owner (MIGRATE_DATABASE_URL)
make run            # start the API with .env (falls back to .env.example)
curl -i http://127.0.0.1:8081/livez    # 200 {"status":"ok"}: process up (no DB)
curl -i http://127.0.0.1:8081/readyz   # 200 when the DB answers a ping; 503 problem when down or shutting down
make check          # local CI: gofmt, vet, golangci-lint, govulncheck, sqlc vet/diff, openapi validate +
                    # lint (vacuum) + breaking (oasdiff) + generated-code diff, go test -race (security tests)
make fuzz           # FuzzDecodeJSON for 20s (FUZZTIME=…); seeds also run in make test
make generate       # regenerate sqlc (internal/platform/db/q) and oapi-codegen (internal/api/gen)
```

`make help` lists every target.

### Dev login (development only)

```sh
make seed-dev       # idempotent fixture (owner role): tenant "Palemo Dev", division "Operations" (supervisor@ supervises,
                    # staff@ is in team "Ops Team"), users admin@ / manager@ / supervisor@ / staff@palemo.test
make run            # builds with -tags devlogin; dev login is enabled only when APP_ENV=development
curl -i -X POST http://127.0.0.1:8081/api/v1/auth/dev-login -H 'Origin: http://127.0.0.1:8081' \
     -H 'Content-Type: application/json' -d '{"email":"admin@palemo.test"}'   # 200 Me + Set-Cookie __Host-palemo_session
curl -i http://127.0.0.1:8081/api/v1/me -H 'Cookie: __Host-palemo_session=<token>'
```

With an http `PALEMO_PUBLIC_ORIGIN` in development (as in `.env.example`) the cookie is
`palemo_session_dev` instead: see "Cookie lokal untuk Safari/WebKit" below.

`make build` (production) compiles without the `devlogin` tag: the binary contains only a stub that
answers 404 for `POST /auth/dev-login`. Unknown, deactivated and ambiguous emails all get the same
422 (`errors[0].code = login_failed`). Login is rate limited per IP (10/min).

Session lifetimes: `SESSION_IDLE_TIMEOUT` (default `60m`) and `SESSION_ABSOLUTE_TIMEOUT` (default `12h`);
see the configuration table.

## Toolchain and pinned versions

| Item | Version | How |
|---|---|---|
| Go | `go 1.27`, `toolchain go1.27.5` | `go.mod` (GOTOOLCHAIN=auto downloads it) |
| pgx | `github.com/jackc/pgx/v5 v5.13.0` | `go.mod` (≥ v5.12.0 for security fixes) |
| sqlc | `v1.31.1` | `tool` directive in `tools.mod` → `go tool -modfile=tools.mod sqlc` |
| oapi-codegen | `v2.9.0` | `tools.mod` → `go tool -modfile=tools.mod oapi-codegen` |
| golang-migrate CLI | `v4.20.1` | `tools.mod`; built by `make tools` into `.bin/migrate` with tags `postgres pgx5` |
| staticcheck | `v0.8.2` (2026.2.2) | `tools.mod` → `make staticcheck` |
| govulncheck | `v1.11.0` | `tools.mod` → `make vuln` |
| kin-openapi validate | `v0.154.0` | `tools.mod` → `make openapi-validate` |
| golangci-lint | `v2.16.0` | release binary in `.bin/`, SHA-256 verified (`scripts/install-golangci-lint.sh`) |
| vacuum (OpenAPI lint) | `v0.43.0` | `tools.mod` → `make openapi-lint` (first build is slow, ~1 min; cached after) |
| oasdiff | `v1.43.0` | `tools.mod` → `make openapi-breaking` |

### Why `tools.mod`

Tool dependencies (sqlc alone pulls in ~200 modules: cloud SDKs, gRPC, wasm runtimes) are kept
out of the application's `go.mod`/`go.sum` by declaring them with `tool` directives in a separate
modfile. Run a tool with `go tool -modfile=tools.mod <name>`; add or upgrade one with
`go get -modfile=tools.mod -tool <pkg>@<version>`. `govulncheck ./...` still scans the
application module (`go.mod`), not the tools.

The migrate CLI chooses database drivers with build tags, which `go tool` cannot pass, so
`make tools` builds it from the version pinned in `tools.mod`
(`go build -modfile=tools.mod -tags 'postgres pgx5' …`). `postgres://` URLs use the
`postgres` driver; `pgx5://` URLs use pgx.

golangci-lint is installed as a binary because upstream does not support `go install` /
`go tool` installs.

## Configuration (environment)

Parsed once in `main`, validated, fail fast. Secrets are never logged (`DATABASE_URL` is shown with
the password masked).

| Variable | Default | Notes |
|---|---|---|
| `APP_ENV` | — (required) | `development`, `test`, `production` |
| `HTTP_ADDR` | `127.0.0.1:8081` | |
| `LOG_LEVEL` | `info` | `debug`/`info`/`warn`/`error` |
| `DATABASE_URL` | — (required) | runtime role `palemo_app` (non-owner, NOBYPASSRLS). The API refuses to start as a superuser/BYPASSRLS role |
| `TRUSTED_ORIGINS` | empty | comma list of `scheme://host[:port]` allowed by `http.CrossOriginProtection` (e.g. Vite dev server). https only in production |
| `DB_MAX_CONNS` | `10` | 1–200 |
| `DB_STATEMENT_TIMEOUT` / `DB_LOCK_TIMEOUT` / `DB_TRANSACTION_TIMEOUT` / `DB_IDLE_IN_TX_TIMEOUT` | `5s` / `2s` / `15s` / `30s` | sent as pool RuntimeParams: a second layer to `ALTER ROLE palemo_app SET …` (`deploy/postgres`). Must satisfy lock < statement ≤ transaction |
| `DB_CONNECT_TIMEOUT` | `5s` | |
| `HTTP_HANDLER_TIMEOUT` | `10s` | per-request context deadline (must be < `HTTP_WRITE_TIMEOUT`). Expensive routes get 20 s via `server.Options.RouteTimeouts` (keyed by mux pattern, validated at startup): today `GET /dashboard/overview`, `GET /dashboard/divisions/{division_id}`, `GET /dashboard/workload`, `GET /dashboard/durations` (`cmd/api/main.go`) |
| `HTTP_MAX_BODY_BYTES` | `1048576` | global cap (the Ecopa webhook uses up to 1 MiB). Every generated `/api/v1` operation is limited to 64 KiB (413 `payload_too_large`) except `createTask` 512 KiB, `createProjectTemplate`/`updateProjectTemplate` 256 KiB, `createKnowledge`/`updateKnowledge` 192 KiB, `reportClientError` 16 KiB, `recordEvent` 4 KiB (`internal/api/handlers/telemetry.go`) |
| `HTTP_READ_HEADER_TIMEOUT` / `HTTP_READ_TIMEOUT` / `HTTP_WRITE_TIMEOUT` / `HTTP_IDLE_TIMEOUT` | `5s` / `15s` / `30s` / `60s` | zero would mean "no timeout", so all are explicit |
| `SHUTDOWN_DRAIN_DELAY` | `5s` | on SIGINT/SIGTERM `/readyz` answers 503 for this long before `Server.Shutdown` (0–1m; 0 disables) |
| `HTTP_SHUTDOWN_TIMEOUT` | `20s` | `Server.Shutdown` deadline for in-flight requests; background jobs stop (≤ 10 s), then the pool closes |
| `TRUSTED_PROXY_CIDRS` | empty | comma list of CIDRs/IPs of reverse proxies whose `X-Forwarded-For`, `X-Forwarded-Proto` (HSTS) and `X-Request-Id` are trusted. Empty: the client IP is the TCP peer and `X-Request-Id` is always generated |
| `PALEMO_JOBS` | `on` | `on`/`off`: run River workers and periodic jobs (cleanup, audit retention purge, Ecopa reconciliation) in this process; `off` = insert-only |
| `WEB_DIST_DIR` | `../web/dist` | SPA build directory, relative to the working directory (`v2/api`). Missing → logged at startup, non-API paths answer 404 |
| `WORDCRAFT_DIR` | `.wordcraft/0.21.0` | Wordcraft editor release served at `/editor/` (`scripts/fetch-wordcraft.sh`). Missing → logged at startup, `/editor/` answers 404 |
| `SESSION_IDLE_TIMEOUT` / `SESSION_ABSOLUTE_TIMEOUT` | `60m` / `12h` | session lifetimes |
| `PALEMO_PUBLIC_ORIGIN`, `PALEMO_SECRET_KEYS`, `PALEMO_OIDC_PKCE`, `PALEMO_ECOPA_ALLOW_INSECURE_HTTP`, `PALEMO_DB_OWNER_URL` | see `.env.example` | Ecopa integration (ECOPA.md) and the owner DSN for `ecopa` CLI subcommands (falls back to `MIGRATE_DATABASE_URL`). `PALEMO_SECRET_KEYS` is a secret: never commit or log it |

### Probes, timeouts and error mapping

- `GET /livez`: 200 while the process serves HTTP; never touches the DB. `GET /readyz`: DB ping
  (2 s); 503 `database_unavailable` or `shutting_down`. Both outside `/api/v1`, no auth, `no-store`.
- Shutdown: signal → readiness off (`/readyz` 503) → `SHUTDOWN_DRAIN_DELAY` (still serving) →
  `Server.Shutdown(HTTP_SHUTDOWN_TIMEOUT)` → River `jobs.Stop` (graceful, up to 10 s: running jobs
  finish; River is started with a context the signal does not cancel) → pool close. A second signal
  kills the process.
- Timeout errors map in `httpx.ProblemFor`, all with `Retry-After: 1` and no Postgres text:
  `context.DeadlineExceeded` → 503 `timeout`; SQLSTATE `57014` (statement timeout / query
  cancelled) → **503** `query_timeout` (503 rather than 504: the API is the origin server, not a
  gateway); `25P03`/`25P04` (idle-in-transaction / transaction timeout) → 503
  `transaction_timeout`; `55P03` (lock_timeout), `40P01` (deadlock) and `40001` (serialization
  failure) → 409 `lock_timeout` (retryable: the transaction was rolled back, nothing was applied).
- `Cache-Control: no-store` is set on every `/api/v1` response (middleware `NoStore`, before
  routing, so errors carry it too). There is no CORS middleware: the web app is same-origin and no
  `Access-Control-*` header is ever sent.

`MIGRATE_DATABASE_URL` (owner role) is used only by the migrate targets, never by the API.

## Layout

```
cmd/api/                    composition root: config → logger → pool → server.NewHandler → http.Server
internal/server/            handler composition (middleware chain, /livez + /readyz, generated /api/v1 routes)
                            + route ↔ OpenAPI parity test (testdata/unimplemented-operations.txt)
api-contract/               vacuum lint ruleset + oasdiff baseline (openapi.baseline.yaml)
internal/api/
  gen/                      GENERATED by oapi-codegen from openapi.yaml (models, std-http + strict server)
  apicodec/                 json/v2 codec for generated code (RejectUnknownMembers) + problem error handlers
internal/securitytest/      core DB security tests (RLS, cross-tenant, composite FK, append-only audit)
internal/platform/
  testdb/                   test harness: migrated template DB, one clone per test, runtime-role pool
  db/q/                     GENERATED by sqlc from db/queries (stdlib uuid.UUID)
  apperr/                   domain error kinds (ErrNotFound, ErrForbidden, …) + ValidationError
  config/                   env parsing/validation
  db/                       pgx pool (role check), InTenantTx (set_config('app.tenant_id', $1, true)), InTx
  health/                   GET /livez (no DB), GET /readyz (DB ping 2s; 503 when down or shutting down)
  httpx/                    RFC 9457 problem writer, the single error→status mapping, DecodeJSON (json/v2,
                            RejectUnknownMembers, MaxBytesReader), WriteJSON, Router (problem 404/405)
  logx/                     slog JSON handler: request_id/tenant_id/actor_id from the context or the
                            per-request reqctx.Info holder (so the `http request` access line and the
                            `panic recovered` line carry them; access lines also carry `route`, the
                            matched mux pattern), secret redaction
  middleware/               RequestID, AccessLog, Recover, APISecurityHeaders, BodyLimit, CrossOrigin
  reqctx/                   request-scoped context values
```

## Conventions for feature code

- Handlers: `httpx.DecodeJSON(w, r, &req, limit)` → hand-written `Validate()` → service →
  `httpx.WriteJSON` / `httpx.WriteError(w, r, logger, err)`. Never write status codes for domain errors
  by hand.
- Errors map in one place (`httpx.ProblemFor`): not found **or cross-tenant** → 404, forbidden → 403,
  unauthenticated → 401, validation → 422 (`errors[].field`), body too large → 413, conflict / unique
  violation → 409, stale version → 412, anything else → 500 with no internal detail. Use
  `apperr.New(kind, code, detail)` to give a stable `code` and client-safe `detail`.
- Every read/write of tenant data runs inside `db.InTenantTx(ctx, pool, tenantID, fn)` with the
  tenant from the session. `tenant_id`/`actor_id` never come from the client.
- Log with `logger.InfoContext(ctx, …)` so request/tenant/actor IDs are attached.
- Middleware order (outermost first): RequestID → AccessLog → Recover → APISecurityHeaders →
  NoStore(/api/v1) → BodyLimit → RequireJSON (415) → CrossOrigin → Deadline → Session (401) →
  RateLimit → router → param binding → authz pre-check → body decode → idempotency → authz guard → handler
  (see `internal/server/server.go`).
- Authorization: every operationId has a policy in `internal/authz/policies.go` (startup check + test).
  `ResHandler` operations must call `authz.Require(ctx, action, resource)` after loading the resource.
- Handlers live in `internal/api/handlers` (one struct per area); every operation is implemented, so the
  generated `Unimplemented` fallback (`make handlers-fallback`, 501 `not_implemented`) serves none and
  `internal/server/testdata/unimplemented-operations*.txt` are header-only. Run mutations
  with `Deps.InTx` and record them with `audit.Record` in the same transaction.

### Web app (same origin)

The API serves the web SPA from `WEB_DIST_DIR` (default `../web/dist`). To test it same-origin on
http://localhost:8081:

```sh
(cd ../web && bun run build)   # writes ../web/dist
make run                        # API on 127.0.0.1:8081 (HTTP_ADDR); open http://localhost:8081
```

`/api/*`, `/auth/*`, `/oidc/*`, `/webhooks/*`, `/livez` and `/readyz` are never answered with
`index.html` (unknown paths or wrong methods → problem 404/405). `index.html` and client routes are
`no-cache` with a strict CSP (no `unsafe-inline`/`unsafe-eval`, `frame-ancestors 'none'`,
`object-src 'none'`, `base-uri 'self'`); hashed `/assets/*` are `immutable` for a year; missing
assets are 404 (never HTML). Client routes (deep links such as `/tasks/…`) get `index.html` only
when the request accepts `text/html` (browsers do); `curl` without `-H 'Accept: text/html'` sees
404 problem+json there. HSTS is sent only over TLS or for a trusted proxy's
`X-Forwarded-Proto: https`. For hot reload use the Vite dev server (`cd ../web && bun run dev`),
which proxies `/api` to the API.

### Wordcraft editor (`/editor/`)

Knowledge documents are .docx files edited in the [Wordcraft](https://github.com/storytold/wordcraft)
web build (owner decision 2026-12-13 #3). The API serves the pinned release same-origin at
`/editor/` from `WORDCRAFT_DIR` (default `.wordcraft/0.21.0`, gitignored, ~200 MB with the
precompressed copies). Install it once (and after a version bump):

```sh
./scripts/fetch-wordcraft.sh            # curl + unzip + gzip + brotli; ~127 MB wasm
WORDCRAFT_BROTLI_QUALITY=9 ./scripts/fetch-wordcraft.sh   # faster, slightly larger .br
```

The script downloads `wordcraft-web-0.21.0.zip` and `SHA256SUMS.txt` from the official GitHub
release, refuses to continue unless the zip's SHA-256 equals both the value listed in
`SHA256SUMS.txt` and the hash pinned in the script, extracts into an empty temporary directory
(no symlinks allowed), writes `.br`/`.gz` siblings (kept only when smaller) and swaps the result
into place. Brotli quality 11 on the wasm takes a few minutes. Without the directory the server
still starts, logs a warning and `/editor/` answers 404.

Serving (`internal/web/editor.go`): `application/wasm`; `Content-Encoding` from the precompressed
sibling chosen by `Accept-Encoding` (br > gzip > identity, `Vary: Accept-Encoding`);
`Cache-Control: public, max-age=31536000, immutable` for content-hashed files and `no-cache` for
`index.html` and other files; dotfiles and direct `.br`/`.gz` requests are 404. `/editor/` has
its own CSP (`web.EditorCSP`): `script-src 'self' 'wasm-unsafe-eval'` plus the hash of
`index.html`'s inline module script (no `unsafe-inline` for scripts), `style-src 'unsafe-inline'`,
`blob:`/`data:` for images, fonts, media, `connect-src` and workers, `frame-ancestors 'self'`,
`X-Frame-Options: SAMEORIGIN`; no COOP/COEP (Wordcraft does not use `SharedArrayBuffer`). The rest
of the app keeps its strict CSP (`frame-ancestors 'none'`).

The web app frames `/editor/?host=parent` (same origin) and exchanges the document by
`postMessage` (`wordcraft:ready` → `wordcraft:open {name, bytes}`; `wordcraft:save {name, saveAs,
bytes}`, `wordcraft:dirty`, `wordcraft:failed`; see `HOSTING.md` in the release directory), then
stores it with `PUT /api/v1/knowledge/{id}/document` (raw body, `If-Match`). **Vite dev server:**
proxy `/editor` to the API as well as `/api` (e.g. `server.proxy: { '/api': 'http://127.0.0.1:8081',
'/editor': 'http://127.0.0.1:8081' }`), so the iframe stays same-origin with the dev page.

Document uploads (`PUT /knowledge/{id}/document`): up to 50 MiB (413 above; the route is exempt
from the global `HTTP_MAX_BODY_BYTES` cap and from the JSON-only check), deadline 2 minutes
(connection read/write deadlines extended for that authenticated route only). The body is held in
memory for validation and the bytea write: one upload at a time per user, at most 8 bodies received
at once, and at most 2 validated/written at once (that slot is taken only after the body arrived,
so slow clients never hold it). Worst case ≈ 8 × 50 MiB + 2 × 100 MiB; set `GOMEMLIMIT` (e.g.
`1GiB`) in the deployment as a backstop. Downloads (`GET …/document`) are streamed from Postgres
in 512 KiB slices (one short transaction each, pinned to the stored SHA-256; a replacement
mid-download aborts the transfer), so they hold no slot and about one slice of memory. Large
responses (document downloads, editor files) roll the connection write deadline forward while the
client keeps reading (`httpx.ProgressIdle` 30 s without progress, `httpx.ProgressMax` 30 min in
total) instead of the server-wide `HTTP_WRITE_TIMEOUT`. Behind a reverse proxy, serving
`/editor/` from the proxy is cheaper (sendfile) but optional.
Validation is lenient (`internal/docx`): readable ZIP, ≤ 100000 entries, ≤ 500 MiB declared
uncompressed, no DTD/entity declaration in any XML part; extraction failures store the document
with `extraction_status: failed`. Extraction streams every XML part with bounded state (structural
parts such as relationships, content types, styles and numbering above 8 MiB are ignored; element
nesting ≤ 256; 10M tokens), so its memory does not grow with the number of XML elements.

## Generated code

| Source | Config | Output | Targets |
|---|---|---|---|
| `db/migrations` + `db/queries/*.sql` | `sqlc.yaml` | `internal/platform/db/q` | `sqlc-generate`, `sqlc-vet`, `sqlc-diff` |
| `openapi.yaml` | `oapi-codegen.yaml` | `internal/api/gen/api.gen.go` | `openapi-generate`, `openapi-diff`, `openapi-validate` |

Never edit generated files; golangci-lint skips them (`exclusions.generated: strict`).

**sqlc tenant rules** (`sqlc vet`, offline): sqlc vet sees the rewritten SQL (`SELECT *` expanded,
`--` comments stripped), so the rules are anchored on the WHERE clause:

- `tenant-where`: the first WHERE predicate must be `tenant_id = $n` (or an INSERT listing
  `tenant_id`; for the `tenants` table itself `FROM tenants WHERE id = $n` / `UPDATE tenants … WHERE id = $n`).
- `tenant-no-or`: no `OR` in tenant-scoped queries (precedence could bypass the tenant predicate).
  Use `IN`/`ANY`, row comparisons, or separate queries.
- `no-block-comment`: no `/* */` (they survive rewriting and could spoof the rule).
- Exemption: queries named `Global*` are reviewed pre-tenant or cross-tenant queries (session lookup,
  Ecopa SSO/webhook/platform, maintenance jobs, platform audit). Each must be reviewed individually
  (`sqlc.yaml`) because it bypasses the tenant-where/no-OR rules. List them with `grep -h '^-- name: Global' db/queries/*.sql`; today 38 in
  `ecopa_sso` (12), `ecopa_events` (7), `maintenance` (7), `sessions` (3), `ecopa_platform` (3),
  `ecopa_config` (2), and one each in `ecopa_registration`, `platform_audit`, `idempotency`, `users`
  (`GlobalFindActiveUserByEmailForDevLogin`).

The rules are a text heuristic (joins, subqueries and `INSERT … SELECT` are not analysed); RLS is
the second layer that catches what they miss.

**oapi-codegen**: models + `std-http-server` + `strict-server`, `nullable-type: true` (PATCH
"absent" vs `null`), `format: uuid` mapped to stdlib `uuid.UUID`. Generated strict handlers decode
bodies through the oapi-codegen runtime codec; `server.NewHandler` installs `apicodec.Codec`
(encoding/json/v2 + `RejectUnknownMembers`) so unknown, case-mismatched, duplicate and trailing
members are rejected, and maps body/parameter errors to problem+json (`invalid_parameter`,
428 `precondition_required` for a missing `If-Match`). Responses are encoded with
`httpx.MarshalOptions` (`marshalNullable`): an unset or null `nullable.Nullable` field encodes as
`null` (omitted when tagged `omitempty`), never as a zero value such as `""`.

## Tests

Lean (PLAN §7): only core security tests, against real Postgres 18 **as the runtime role** so RLS
is exercised. `internal/platform/testdb` builds a template database once per migration set
(`palemo_test_tpl_<hash>`, as the owner role; reused across runs and rebuilt when a migration
changes) and gives every test its own `CREATE DATABASE … TEMPLATE …` clone, dropped in `t.Cleanup`.
Tests are safe for `t.Parallel()`.

| Variable | Default |
|---|---|
| `TEST_DB_OWNER_URL` | `MIGRATE_DATABASE_URL` from `.env` (else `.env.example`); database name replaced |
| `TEST_DB_APP_URL` | `DATABASE_URL` from `.env` (else `.env.example`); database name replaced |
| `TEST_DB_SKIP_UNAVAILABLE=1` | skip DB tests when Postgres is unreachable (default: fail) |

Port 5432 (legacy Postgres) is refused. Covered: runtime role unprivileged; every tenant table has
RLS enabled + forced + a policy (`sessions` exempt); cross-tenant read/update/delete/insert blocked
by RLS even with a wrong or missing filter; composite FKs reject other tenants' parents; task
single-parent CHECK; `audit_events` append-only; `app.tenant_id` does not leak across pooled
connections; `InTenantTx` rollback; HTTP: `/livez`, `/readyz` (503 while shutting down),
problem+json with `request_id` and `no-store`, no CORS headers, 413, cross-origin 403, handler
deadline → 503 `timeout`, timeout SQLSTATE mapping without SQL text, unknown JSON members
rejected (DecodeJSON and generated handlers).

Cheap contract guards (PLAN §2c):

- **RLS catalog** (`securitytest`): every `public` table with `tenant_id` (plus `tenants`) has RLS
  enabled + forced + a policy; exemptions only `sessions`, `schema_migrations`.
- **Route ↔ OpenAPI parity** (`internal/server/routes_test.go`): with the API mounted, the
  registered mux patterns equal the spec operations exactly; with the production composition, every
  spec `operationId` is either served or listed in `internal/server/testdata/unimplemented-operations.txt`.
  When a handler ships, remove its id from that list; when an operation is added to the spec, add it.
- **Fuzz** `FuzzDecodeJSON` (`httpx`): no panic, client errors only, oversized → 413, unknown
  members never accepted. Seeds run in `make test`; `make fuzz` fuzzes for 20 s.
- **OpenAPI lint** `make openapi-lint`: vacuum recommended + OWASP limit rules + Palemo rules
  (camelCase `operationId`, closed request bodies, 429/500 on every API operation, list 400 =
  `InvalidCursor`, 412/428 on versioned PATCH). Errors fail; warnings are reported only (3 today: the
  intentionally unreferenced `MethodNotAllowed`, `NotImplemented` and `EcopaLoginError` components).
- **Breaking changes** `make openapi-breaking`: `oasdiff breaking --fail-on ERR
  api-contract/openapi.baseline.yaml openapi.yaml`.

### Updating the OpenAPI baseline

The baseline is the last accepted contract. Additive changes pass without touching it. For an
intentional breaking change (allowed only while no client consumes that part of the contract, or
with a documented migration):

1. Change `openapi.yaml`; `make openapi-breaking` lists the breaking changes — review each.
2. Record the reason in the change description (and PLAN/notes if it changes a decision).
3. `make openapi-baseline` (copies `openapi.yaml` to `api-contract/openapi.baseline.yaml`) and
   commit both files together, after `make openapi-generate` and the web client regeneration.

Also refresh the baseline after any accepted contract release, so later diffs compare against it.

## Required `mission_id` on objective create (contract exception)

`objectives.mission_id` is required (owner decision 2026-12-12, migration 000024), but
`ObjectiveCreate.mission_id` is kept out of the schema's `required` list so the change stays additive
for `oasdiff breaking` (a new required request property is breaking). The server enforces it: missing
→ 422 `mission_id` `required` (or `division_has_no_missions` when the division has no active
mission). Clients must always send it. Move it into `required` at the next breaking-allowed window.

`divisions.mission` (free text) was frozen by 000024 (expand/contract) and dropped by 000025 (the
contract step; apply it only once no pre-000024 binary runs). `Division.mission` (deprecated) is
composed from `division_missions`; the 000025 down migration re-adds the column and refills it from the
active missions joined by newline.

## If-Match on deletes (contract exception)

PATCH/PUT require `If-Match` (428 when missing). Deletes are the exception: only `deleteKnowledge`
requires it. `deleteObjective`, `deleteKpi`, `deleteProjectTemplate`, `deleteProject`, `deleteTask`,
`deleteChecklistItem` and the `submitTask` action use `IfMatchOptional` (412 when present and stale,
accepted when missing). Making it required is a breaking change, deferred to the next
breaking-allowed window (PLAN §2a). Until then the web client must always send `If-Match` on these
requests; authorization is enforced either way.

## Migrations: dirty state

A failed migration leaves golang-migrate "dirty". Inspect with `make migrate-version`, repair the
database by hand (as `palemo_owner`), then `make migrate-force V=<last good version>` and rerun
`make migrate-up`. `CREATE INDEX CONCURRENTLY` must be in its own migration file.

Recent migrations: `000021_kpi_actual_function` adds SQL `progress_kpi_actual(source, stored, done,
total)`, the single SQL definition of a KPI's actual value (mirror of Go `progress.Actual`, parity
tested), and clamps `progress_kpi_achievement` to ±1e12 like Go. `000022_pending_onboarding_sub_index`
adds a partial index used to invalidate open Ecopa onboardings by subject.

## Ecopa SSO lokal dengan Keycloak

Khusus development (ECOPA.md §16b). Keycloak 26.8.2 menggantikan Ecopa untuk uji SSO manual dan
back-channel logout sungguhan. Compose-nya terpisah dari `compose.yaml` (Postgres): project
`palemo_v2_idp`, port `127.0.0.1:8180` (8080 dipakai aplikasi lain). Semua secret di sini **dev-only**
dan dibangkitkan acak oleh `deploy/idp/setup.sh` ke `deploy/idp/.env` (gitignored, mode 600). Realm
tidak memuat secret: `realm-palemo.json` memakai placeholder `${PALEMO_IDP_CLIENT_SECRET}` dan
`${PALEMO_IDP_USER_PASSWORD}` yang di-resolve saat `--import-realm`.

Isi realm `palemo-dev`:
- client confidential `http://localhost:8081` (client_id **sama dengan** `PALEMO_PUBLIC_ORIGIN`;
  lihat catatan di bawah), standard flow, `client_secret_post` diterima, redirect
  `http://localhost:8081/auth/ecopa/callback`, PKCE opsional (kolom PKCE kosong);
- back-channel logout `http://host.docker.internal:8081/oidc/backchannel-logout`, *session required*
  **off** (logout token hanya berisi `sub`, seperti Ecopa);
- mapper: audience hardcoded `http://localhost:8081` (Add to ID token), `organization` = `{id, slug,
  name}` dari atribut user `org_id`/`org_slug`/`org_name`, `platform_admin` (boolean), `app_role`;
- user uji (password semua = `PALEMO_IDP_USER_PASSWORD` di `deploy/idp/.env`, email `<username>@palemo.test`):

| username | organization | platform_admin | app_role | Dipakai untuk |
|---|---|---|---|---|
| `platform-owner` | `1` Organisasi Default | true | admin | kasus 1 (tenant lama ditautkan ke org default) |
| `owner-b` | `1002` PT Bumi | false | admin | kasus 2 (wizard workspace) |
| `member-b` | `1002` PT Bumi | false | user | kasus 3 lalu kasus 1 setelah workspace dibuat |
| `member-c` | `1003` PT Cakra (tanpa tenant) | false | user | kasus 3 (`workspace_not_ready`) |
| `no-org` | `null` | false | user | `ecopa_no_organization` |

`sub` Keycloak = id user tetap di realm (`00000000-0000-4000-8000-0000000000b1` untuk `owner-b`, dst.).

### Langkah

```sh
# 1. IdP
./deploy/idp/setup.sh                                  # sekali; tidak menimpa .env yang ada
docker compose -f deploy/idp/compose.yaml up -d        # ±30 dtk sampai healthy
curl -s http://localhost:8180/realms/palemo-dev/.well-known/openid-configuration | head -c 200

# 2. API (.env, dev saja): APP_ENV=development, PALEMO_PUBLIC_ORIGIN=http://localhost:8081,
#    PALEMO_ECOPA_ALLOW_INSECURE_HTTP=true, PALEMO_OIDC_PKCE=auto, dan kunci dev:
echo "PALEMO_SECRET_KEYS=dev1:$(openssl rand -base64 32)" >> .env
make db-up migrate-up seed-dev

# 3. Konfigurasi integrasi tanpa alur registrasi (Keycloak tidak punya API registrasi Ecopa).
#    client secret dibaca dari stdin; perintah hanya ada di APP_ENV=development.
( set -a; . ./.env; . ./deploy/idp/.env; set +a
  printf '%s' "$PALEMO_IDP_CLIENT_SECRET" | go run ./cmd/api ecopa dev-configure \
    --ecopa-url http://localhost:8180/realms/palemo-dev --client-id http://localhost:8081 )

# 4. Kasus 1: tautkan tenant seed "Palemo Dev" ke organisasi default Ecopa (id "1"), sekali saja.
( set -a; . ./.env; set +a
  TENANT_ID=$(docker exec palemo_v2_postgres psql -U postgres -d palemo_v2 -Atc \
    "select id from tenants where name = 'Palemo Dev'")
  go run ./cmd/api ecopa link-tenant --tenant-id "$TENANT_ID" --organization-id 1
  go run ./cmd/api ecopa status )

# 5. Jalankan API di 127.0.0.1:8081 (make run) — origin harus persis http://localhost:8081.
```

### Cookie lokal untuk Safari/WebKit

Safari/WebKit tidak menyimpan cookie `Secure` (jadi juga cookie berprefix `__Host-`) di
`http://localhost`, walaupun halamannya *secure context*. Akibatnya cookie binding OIDC
`__Host-palemo_oidc` tidak pernah kembali (callback → `/login?error=ecopa_state_invalid`) dan
cookie sesi `__Host-palemo_session` tidak bertahan. Karena itu ada **mode cookie lokal yang tidak
aman**, aktif otomatis hanya bila `APP_ENV=development` **dan** `PALEMO_PUBLIC_ORIGIN` berskema
`http` (yang sendiri butuh `PALEMO_ECOPA_ALLOW_INSECURE_HTTP=true`, ditolak di luar development).
Dalam mode ini cookie bernama `palemo_session_dev`, `palemo_oidc_dev`, `palemo_onboarding_dev`,
tanpa `Secure`; `HttpOnly`, `SameSite=Lax`, `Path=/` dan tanpa `Domain` tetap. API mencatat WARN
`local insecure cookie mode` saat start. Nama dan atribut diputuskan di satu tempat
(`internal/platform/cookies`, dari `config.Config.LocalInsecureCookies`).

Production dan test **tidak berubah**: selalu `__Host-…` + `Secure`, dan origin http tetap ditolak
config. Development lewat https (atau tanpa `PALEMO_PUBLIC_ORIGIN`) juga tetap memakai `__Host-`.

Login lewat browser: buka `http://localhost:8081/auth/ecopa/redirect?return_to=/` (atau tombol
"Masuk dengan Ecopa" di web), masuk di halaman Keycloak dengan user dari tabel, lalu cek
`GET /api/v1/me`. Gunakan jendela privat per user, atau keluar dari Keycloak di antara percobaan
(Keycloak mengingat session SSO-nya).

1. `platform-owner` → masuk ke tenant "Palemo Dev" (kasus 1), user baru dibuat sebagai `admin`
   (Platform Owner di tenant organisasinya sendiri), `me.platform_admin = true`.
2. `member-b` sebelum workspace ada → `/login?error=workspace_not_ready` (kasus 3, tanpa wizard).
   `member-c` → hasil yang sama. `no-org` → `/login?error=ecopa_no_organization`.
3. `owner-b` → `/onboarding/workspace` (kasus 2); buat workspace (`POST
   /api/v1/auth/ecopa/onboarding/workspace`) → tenant baru tertaut ke org `1002`, owner-b `admin`.
4. `member-b` lagi → langsung ke tenant PT Bumi sebagai `staff` (kasus 1). Tidak pernah bisa memilih
   atau melihat tenant lain.

Back-channel logout (Keycloak memanggil API di host lewat `host.docker.internal:8081`):
- Admin console `http://localhost:8180/admin` (user `admin`, password `KC_BOOTSTRAP_ADMIN_PASSWORD`)
  → realm `palemo-dev` → Users → pilih user → tab Sessions → **Sign out** (atau Sessions → *Sign out
  all active sessions*); atau
- RP-initiated: buka `ecopa_logout_url` dari `GET /api/v1/auth/config`
  (`…/realms/palemo-dev/protocol/openid-connect/logout`) dan konfirmasi.
Keycloak mengirim satu `logout_token` (form, RS256, `sub` tanpa `sid`, `aud` = origin) per session
Keycloak user itu. Hasil yang diharapkan: `200 {"status":"logged_out"}` dan request berikutnya dengan
cookie Palemo lama → `401`.

PKCE: dengan `PALEMO_OIDC_PKCE=auto` API mengirim `code_challenge` (S256) karena discovery Keycloak
mengiklankannya; dengan `PALEMO_OIDC_PKCE=off` (restart API) tidak ada PKCE, persis seperti Ecopa, dan
login tetap berhasil karena client tidak mewajibkan PKCE. Cek parameter di URL redirect ke Keycloak.

Origin lain (mis. server 8081 sedang dipakai): realm hanya memuat client `http://localhost:8081`. Klon
client itu lewat admin API (atau admin console → Clients → Import) dengan client_id, redirect URI, audience
mapper dan `backchannel.logout.url` (`http://host.docker.internal:<port>/oidc/backchannel-logout`) memakai
origin baru, lalu jalankan langkah 3 dengan `--client-id` origin itu dan API dengan `PALEMO_PUBLIC_ORIGIN`
serta `HTTP_ADDR` yang sama. Client tambahan hilang saat `down` (realm diimpor ulang).

Selesai: `docker compose -f deploy/idp/compose.yaml down` (tanpa volume; realm diimpor ulang saat
`up`, session dan perubahan di admin console hilang). Rotasi secret: hapus `deploy/idp/.env`, jalankan
`setup.sh`, `down` + `up`, ulangi langkah 3.

Perbedaan dari Ecopa (yang ditanggung fake Ecopa `internal/ecopa/ecopatest` di tes otomatis):
issuer Keycloak berupa URL (Ecopa: `"ecopa"`); ID token Keycloak berisi `sid` dan `azp`; logout token
ber-header `typ: Logout`; discovery mengiklankan PKCE dan banyak metode auth; tidak ada API registrasi,
webhook HMAC, maupun API akses (`/api/apps/{slug}/accesses`); `ecopa_profile_url`
(`{ecopa_url}/profile/edit`) tidak ada di Keycloak (akun: `…/realms/palemo-dev/account`).
Client_id sengaja diisi origin: logout token Keycloak selalu ber-`aud` = client_id saja (mapper
audience hanya berlaku untuk ID/access token), jadi hanya dengan client_id = origin kedua token
memiliki `aud` = origin seperti Ecopa.
