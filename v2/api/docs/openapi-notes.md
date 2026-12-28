# openapi.yaml — notes

Contract for phases 1, 1b, 2, 3 (PLAN §2a, §2b, §3). `openapi.yaml` is the source of truth;
edit it directly. Not in this version: time tracking, dashboard, knowledge, audit view, Ecopa.

## Conventions used

- Server `/api/v1`. Probes `GET /livez` and `GET /readyz` are in the contract with a path-level
  `servers: [{url: /}]` (served at the root, no auth); oapi-codegen excludes them
  (`exclude-operation-ids`), they are hand-written in `internal/platform/health`.
- `GET /users` is admin only (`x-required-role: admin`). Pickers use `GET /people`
  (`listPeople`, `UserSummary` items with `role` and `division_ids`; no email/status).
  `UserSummary` keeps `name` (the user's display name) for consistency with `User.name`.
- Every list operation answers 400 with the shared `InvalidCursor` response
  (`invalid_cursor` / `invalid_parameter`); enforced by `make openapi-lint`.
- `Cache-Control: no-store` on every `/api/v1` response; no CORS. `RateLimit`/`RateLimit-Policy`
  use draft-12 syntax and are informative only; `429` + `Retry-After` is the stable contract.
- Lint: `make openapi-lint` (vacuum, `api-contract/vacuum-ruleset.yaml`). Breaking changes:
  `make openapi-breaking` (oasdiff vs `api-contract/openapi.baseline.yaml`); see README.
- Session cookie `__Host-palemo_session` applies to every operation (global `security`),
  except `devLogin` (no auth) and `reportClientError` (session optional, so the login page
  can report errors).
- Every create (POST that returns 201) and retryable action (`submitTask`, `decideReview`)
  requires `Idempotency-Key`. PUT/PATCH/DELETE are idempotent and don't take it.
  `devLogin`, `logout` and `reportClientError` don't take it.
- Versioned resources expose `version`; the ETag is `"<version>"`. PATCH/PUT need `If-Match`
  (missing → 428, stale → 412). DELETE and `submitTask` accept an optional `If-Match`.
  `PATCH /me` changes only the locale and has no `If-Match`.
- Sub-resource PUTs (`/divisions/{id}/supervisors`, `/teams/{id}/members`,
  `/objectives/{id}/people`, `/objectives/{id}/kpi-weights`, `/projects/{id}/people`) use the
  parent's ETag and increment the parent's version.
- `GET /tasks/{id}/feed` merges the comments and activity of a task, newest first, in one bounded
  cursor page. Each source is read once per page with the same access rule as its own list. Identical
  consecutive events collapse into one item with `count`, so a page can hold fewer than `limit` items. A
  submission's `task.submit` and `review.submit` events (same transaction and actor) become one
  `review.submit` item and never split across pages; the audit log keeps both. `kind=comment` or
  `kind=activity` limits the page to one source; a cursor belongs to its `kind`.
- Personal scores: the read returns `if_set` only to someone who may set the score now. `calculation` in it
  identifies the numbers shown; `setPersonalScore` needs it back and answers `409 personal_score_changed` when the
  data has changed since. A set score is returned from its stored copy, never recalculated. `if_set` also reaches
  the only active admin or manager for the own score; `self_set` marks the result.
- `PersonalScoreKpi.achievement` is the number of the KPI page. `counted` differs from it by the 0 to 100 limit and
  by `zero_periods`.
- `GET /dashboard/divisions/{id}` is also the year-end report: `months` has one entry per month up to December, with
  `achievement` null after the last measured month. `kpis_counted_from_tasks` KPIs appear only in that last month.
- `TaskDetail.created_by_user` is the creator's id and name; `null` when the creator is unknown.
- KPI weights: `KpiCreate`/`KpiUpdate` have no `weight`. Adding or deleting a KPI resets the
  objective's weights to an equal integer split. Custom weights are set all at once with
  `PUT /objectives/{id}/kpi-weights` because the total must always be 100
  (`kpi_weights_not_100`, `kpi_weights_incomplete`).
- Weights are integers (0–100) to avoid `multipleOf` float problems.
- Nullable embedded objects use `oneOf: [$ref, {type: 'null'}]`. Both oapi-codegen (`*T`) and
  Orval (`T | null`) handle this.
- Business-rule failures use Problem `code` values listed in each operation description
  (e.g. `task_parent_conflict`, `review_notes_required`, `self_review_forbidden`).
  Conditional requirements (notes required for revision/reject, at most one parent) are
  documented, not written as `if/then`, because the generators don't support those keywords.
- Read-only computed numbers (`achievement`, KPI `actual` for automatic sources) are not clamped.

## Generator notes (checked 2026-12-11)

- oapi-codegen v2.9.0 (`models`, `std-http-server`, `strict-server`) generates code that
  passes `go vet`. With the default options, nullable optional fields in PATCH bodies become
  `*T`, so the server can't tell "absent" from "null" (for example clearing
  `description`/`due_date`/`assignee_id`). Set `output-options: nullable-type: true`, which
  generates `nullable.Nullable[T]` (github.com/oapi-codegen/nullable). This was checked and
  passes `go vet`.
- Orval 8.52.0 (react-query + fetch + zod + msw mock, `tags-split`) generates code without
  errors.
