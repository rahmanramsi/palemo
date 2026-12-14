# Palemo v2 database

PostgreSQL 18, database `palemo_v2`, migrations in `db/migrations` (golang-migrate v4.20.1 format
`NNNNNN_name.up.sql` / `.down.sql`). Decisions come from `PLAN.md` (K2, K2′, K3, §2b, §5, Q1–Q12).

## Roles

| Role | Use | Notes |
|---|---|---|
| `palemo_owner` | Runs migrations; owns every table/function | Subject to RLS too (`FORCE ROW LEVEL SECURITY`) |
| `palemo_app` | Runtime connection | Not owner, `NOBYPASSRLS`; only the grants listed in each migration. Nothing is granted to `PUBLIC` |

Run migrations (local dev, port 55432 — never 5432, which is the legacy database):

```sh
migrate -path db/migrations -database "$MIGRATE_DATABASE_URL" up
migrate -path db/migrations -database "$MIGRATE_DATABASE_URL" down 1
```

(`go run -tags postgres github.com/golang-migrate/migrate/v4/cmd/migrate@v4.20.1 ...` works too
until the tool is pinned.)

## Migrations

| File | Contents |
|---|---|
| `000001_foundation` | `app_current_tenant_id()`, `set_updated_at()`, `forbid_mutation()`, `auth_tenant_id_by_ecopa_org()`; `tenants`, `users`, `sessions`, `audit_events`, `idempotency_keys` |
| `000002_organization` | `divisions` (vision, mission), `division_supervisors`, `teams`, `team_members` |
| `000003_work_structure` | `project_templates`, `objectives`, `kpis`, `projects`, `objective_people`, `project_people`, `tasks`, `checklist_items` |
| `000004_reviews` | `reviews` (one row per submission), `review_reviewers` |
| `000005_contract_alignment` | Aligns the schema with `openapi.yaml`: task statuses `revision`/`rejected` (no `cancelled`), `tasks.start_date`, `kpis.position`, integer `kpis.weight` 1..100, no project `on_hold`, reviewer pool `assigned_reviewers` |
| `000006_foundation_phase1` | `tenants.tone`, `users.theme`, `sessions.idle_expires_at`; keyset indexes `(tenant_id, name/display_name, id)` for divisions, teams, users; `palemo_app` may UPDATE only `tenants (name, tone, version)`; default privileges revoke `EXECUTE` from `PUBLIC` for owner functions; definer helpers `auth_dev_login_lookup(text)` and `maint_purge_expired_idempotency_keys(int)` |

`time_entries` and `knowledge_items` belong to later phases (4 and 6).

## Conventions

- **Keys**: `uuid DEFAULT uuidv7()`. Every tenant table has `tenant_id uuid NOT NULL REFERENCES tenants`
  and `UNIQUE (tenant_id, id)`.
- **Composite foreign keys**: every child references `(tenant_id, parent_id)`, so the database
  rejects cross-tenant relations even though FK checks bypass RLS. Nullable FKs use MATCH SIMPLE
  (NULL child column = not checked).
- **Division consistency**: `kpis` and `tasks` carry `division_id`; their FKs are
  `(tenant_id, division_id, objective_id)`, `(tenant_id, division_id, kpi_id)` and
  `(tenant_id, division_id, project_id)` (with `ON UPDATE CASCADE`), so a task can never belong to a
  KPI or project of another division.
- **Enums**: `text` + `CHECK (col IN (...))`, not Postgres enum types. Adding a value is a
  single `ALTER TABLE ... DROP/ADD CONSTRAINT` in a migration with a symmetric down; enum types
  cannot drop values and complicate down migrations.
- **Bounds**: `char_length` checks mirror the OpenAPI limits — names/titles ≤ 200 (checklist ≤ 500),
  descriptions ≤ 10000, review notes ≤ 5000, vision ≤ 5000, mission ≤ 10000; JSONB size capped with
  `pg_column_size`. Names must be trimmed; emails must be normalized (`lower(btrim())`).
  Checks on nullable columns must handle NULL explicitly (`notes IS NOT NULL AND ...`), because a
  CHECK that evaluates to NULL passes.
- **Soft delete**: entities with `deleted_at` get no `DELETE` grant; uniqueness and hot indexes are
  partial (`WHERE deleted_at IS NULL`). Membership/assignment rows (`*_people`, `team_members`,
  `division_supervisors`) and `checklist_items` are hard-deleted. Users are deactivated
  (`deactivated_at`), never deleted.
- **Keyset lists** order by `(name, id)` (`display_name` for users) with a matching
  `(tenant_id, name, id)` index; forward queries use `> (after_name, after_id)` (first page:
  `''`, `uuid.Nil`), `*Before` queries use `<` with DESC order and the caller reverses the rows.
- **Optional filters** use `col = coalesce(narg, col)` / `starts_with(..., coalesce(q, ''))`:
  `OR` is banned in tenant queries by `sqlc vet`.
- **`updated_at`** is maintained by the `set_updated_at()` trigger; **`version`** is bumped by the
  application (`If-Match` → 412).
- Rules that need other tables (KPI weights sum to 100 per objective, supervisor has role
  `supervisor`, KPI PIC is in the same division, checklist count per task, reviewer eligibility)
  are enforced by the service layer.

## Row-Level Security (K2′)

- Every tenant table: `ENABLE` + `FORCE ROW LEVEL SECURITY` and policy `tenant_isolation`
  `USING/WITH CHECK (tenant_id = app_current_tenant_id())`; `tenants` uses `id = ...`.
- `app_current_tenant_id()` = `NULLIF(current_setting('app.tenant_id', true), '')::uuid`. Missing
  or empty setting → NULL → **zero rows** and every write rejected. It is a plain `STABLE` SQL
  function, so the planner inlines it and tenant-leading indexes are used.
- The app sets the tenant per transaction: `SELECT set_config('app.tenant_id', $1, true)`
  (transaction-local; never session-level `SET`, which leaks to the next pool user). All reads and
  writes of tenant data therefore run inside a transaction.
- Seeding/fixtures as `palemo_owner` follow the same rule (FORCE RLS): set `app.tenant_id` to the
  new tenant id inside the transaction before inserting the tenant and its rows. Tenant
  provisioning is not granted to `palemo_app` (`tenants`: SELECT, UPDATE only).

### Exceptions

- **`sessions` has no RLS** (K2′): it is read by token hash before the tenant is known. Every
  query must filter by `token_hash`, `user_id`/`tenant_id` or `oidc_sid` explicitly. Flow:
  look up session by `token_hash` → take `tenant_id`, `user_id` → open the tenant transaction
  (`set_config`) → read the user (role, `deactivated_at`) under RLS. No pre-tenant user lookup is
  needed.
- **Ecopa login (phase 8)**: `auth_tenant_id_by_ecopa_org(text)` is `SECURITY DEFINER` (owner),
  fixed `search_path`, returns only the tenant id; `EXECUTE` only for `palemo_app`. It works
  through the owner-only, SELECT-only policy `owner_definer_lookup` on `tenants`. After it
  resolves the tenant, the user is upserted by `(tenant_id, ecopa_sub)` under RLS.
- **Dev login** (`APP_ENV=development` only, enforced by the app): `auth_dev_login_lookup(email)`
  is `SECURITY DEFINER`, fixed `search_path`, returns at most 2 rows `(user_id, tenant_id,
  status)` and no other user data; it reads `users` through the owner-only, SELECT-only policy
  `owner_definer_lookup` on `users` (same pattern as `tenants`, reused by phase 8 `ecopa_sub`
  lookups). The caller rejects 0 rows, 2 rows (email in several tenants) and `disabled`.
- **Idempotency cleanup**: `maint_purge_expired_idempotency_keys(batch)` (definer, batch capped at
  10000) deletes expired keys across tenants through owner-only SELECT/DELETE policies limited to
  `expires_at < now()`. Per-tenant cleanup inside a tenant transaction also works.
- **Sessions expiry**: `expires_at` = absolute (12 h), `idle_expires_at` = idle (60 min, slid by
  a throttled touch, never past `expires_at`). Cleanup deletes by `expires_at`; revoked and
  idle-expired sessions are rejected at lookup and removed at their absolute expiry. The session
  lookup does not join `users` (RLS, tenant unknown): the principal (role, status) is read inside
  the tenant transaction on every request.
- Back-channel logout by `oidc_sid` uses `sessions` directly. Logout by `sub` across tenants will
  need a similar `SECURITY DEFINER` function in phase 8 (not created yet).
- Cross-tenant maintenance (e.g. purging expired `idempotency_keys`) runs per tenant inside a
  tenant transaction, or as a future owner-run job/definer function.

### Identity decisions

- `users.email`: unique per tenant, normalized.
- `users.ecopa_sub`: **unique per tenant** `(tenant_id, ecopa_sub)`, not globally — one Ecopa
  person can belong to several organizations, each mapped to its own tenant and its own user row
  (Ecopa plan D2, multi-organization).
- `tenants.ecopa_organization_id`: globally unique, nullable.

## Append-only data

- `audit_events`: `palemo_app` has SELECT, INSERT only; triggers reject UPDATE/DELETE/TRUNCATE for
  every role including the owner.
- `reviews`: no DELETE grant and a DELETE/TRUNCATE trigger. A `pending` row can be decided once;
  decided rows and the submission columns are immutable (`reviews_guard_update`). One pending
  review per task (partial unique index). Notes are required for `revision_requested`/`rejected`.
  `decided_by` can never equal `assignee_id` or `submitted_by` (CHECK).
- `review_reviewers`: designated reviewers snapshot (pool `designated`); insert-only.
- Shared queues (`division_supervisors`, `managers`, `admins`) are resolved at read time from
  `reviewer_pool` plus current assignments/roles, so a supervisor change takes effect immediately.

## Writing new migrations

1. Next number, both `up` and `down`; `down` drops in reverse order and must leave no objects.
2. New tenant tables: `tenant_id`, `UNIQUE (tenant_id, id)`, composite FKs, RLS ENABLE + FORCE +
   `tenant_isolation` policy, explicit grants to `palemo_app` (never `PUBLIC`), indexes for tenant
   + FK + status/date filters. Revoke `EXECUTE` from `PUBLIC` on new functions;
   `SECURITY DEFINER` functions must set `search_path`.
3. Verify: `up` → `down -all` → `up` on a scratch database created by `palemo_owner`
   (`CREATE DATABASE palemo_v2_migtest`), then test RLS as `palemo_app`; drop the scratch database.

### `CREATE INDEX CONCURRENTLY` rule

Exception until the first production deploy: `000006` creates indexes on existing (empty) tables
with plain `CREATE INDEX`, because `internal/platform/testdb` applies each file as one implicit
transaction and rejects such files. Before the first deploy, testdb must learn to run those files
outside a transaction; from then on the rule below is mandatory.

Plain `CREATE INDEX` is fine in the migration that creates the table (it is empty). Any index
added to an existing table **must use `CREATE INDEX CONCURRENTLY` in its own migration file
containing only that statement** (and `DROP INDEX CONCURRENTLY IF EXISTS` in the down). golang-migrate
runs each file as one multi-statement exec; `CONCURRENTLY` cannot run inside a transaction block
and must not be mixed with other statements. If it fails it leaves an `INVALID` index: drop it
(`DROP INDEX CONCURRENTLY IF EXISTS ...`) before retrying.

### Dirty state procedure

A failed migration leaves `schema_migrations.dirty = true` at version N and golang-migrate refuses
to continue.

1. Read the error and check what was applied: `migrate ... version` and inspect the schema
   (`\d table`). Postgres runs a file without explicit `BEGIN` as one implicit transaction for
   multi-statement exec, so most failures roll back fully — but `CONCURRENTLY` and other
   non-transactional statements may leave partial objects (e.g. `INVALID` indexes).
2. Fix the database by hand to match exactly version N−1 (nothing of N applied) **or** exactly N.
3. Mark the matching version: `migrate ... force N-1` (if you reverted) or `migrate ... force N`
   (if you completed it manually). `force` only rewrites the version row; it runs no SQL.
4. Fix the migration file (never edit a migration already applied in a shared environment —
   add a new one instead) and run `migrate ... up`.

### Cross-tenant data backfill

A migration that must read or rewrite rows of every tenant (e.g. 000024 splitting
`divisions.mission` into `division_missions`) runs as `palemo_owner`, which is subject to FORCE RLS.
Wrap the backfill in `ALTER TABLE … NO FORCE ROW LEVEL SECURITY` / `FORCE ROW LEVEL SECURITY` on the
tables it touches, inside the same migration file: the file is one implicit transaction, so no other
session sees the relaxed state. Never leave a table without FORCE.
