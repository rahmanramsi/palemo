-- kpi_checkins queries (package 5, worker A). Rules: sqlc.yaml (WHERE tenant_id = @tenant_id first, no OR, no block comments).
--
-- One value per KPI per period (kpi_checkins_period_key (tenant_id, kpi_id, period_start)); at
-- most 12 per KPI (periods of the objective's year). Writes run after LockKpiForCheckin (the KPI
-- row FOR UPDATE), so concurrent upserts of the same KPI serialize and the insert-or-replace
-- decision cannot race. value is numeric(18,4), read as float8.

-- The KPI of a check-in write, locked (lock order: objective share lock first, then the KPI, as
-- updateKpi). Only live KPIs.
-- name: LockKpiForCheckin :one
SELECT id, objective_id, actual_source, frequency, version
FROM kpis
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
FOR UPDATE;

-- A check-in changes the KPI's derived actual: bump the KPI version (KPI ETag, objective
-- activity_version = objective version + Σ KPI versions).
-- name: BumpKpiVersion :one
UPDATE kpis
SET version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
RETURNING version;

-- All check-ins of one KPI by period (listKpiCheckins, single-KPI periods).
-- name: ListKpiCheckins :many
SELECT c.id, c.kpi_id, c.period_start, c.value::float8 AS value, c.note, c.created_by,
       cu.display_name AS created_by_name, c.updated_by, c.created_at, c.updated_at, c.version
FROM kpi_checkins c
LEFT JOIN users cu ON cu.tenant_id = c.tenant_id AND cu.id = c.created_by
WHERE c.tenant_id = @tenant_id AND c.kpi_id = @kpi_id
ORDER BY c.period_start
LIMIT 100;

-- Check-ins of a page of KPIs in ONE query (GET /kpis?include_periods=true; no N+1). row_limit
-- = 12 × page size.
-- name: ListKpiCheckinsForKpis :many
SELECT c.id, c.kpi_id, c.period_start, c.value::float8 AS value, c.note, c.created_by,
       cu.display_name AS created_by_name, c.updated_by, c.created_at, c.updated_at, c.version
FROM kpi_checkins c
LEFT JOIN users cu ON cu.tenant_id = c.tenant_id AND cu.id = c.created_by
WHERE c.tenant_id = @tenant_id AND c.kpi_id = ANY(@kpi_ids::uuid[])
ORDER BY c.kpi_id, c.period_start
LIMIT @row_limit;

-- The check-in of one period (upsert: replace or insert), locked.
-- name: GetKpiCheckinForPeriod :one
SELECT id, kpi_id, period_start, value::float8 AS value, note, created_by, updated_by, created_at,
       updated_at, version
FROM kpi_checkins
WHERE tenant_id = @tenant_id AND kpi_id = @kpi_id AND period_start = @period_start
FOR UPDATE;

-- One check-in of a KPI by id, locked (PATCH / DELETE). Another KPI's id → no row (404).
-- name: GetKpiCheckin :one
SELECT id, kpi_id, period_start, value::float8 AS value, note, created_by, updated_by, created_at,
       updated_at, version
FROM kpi_checkins
WHERE tenant_id = @tenant_id AND id = @id AND kpi_id = @kpi_id
FOR UPDATE;

-- name: InsertKpiCheckin :one
INSERT INTO kpi_checkins (tenant_id, kpi_id, period_start, value, note, created_by, updated_by)
VALUES (@tenant_id, @kpi_id, @period_start, @value::float8, sqlc.narg(note)::text, @actor_id, @actor_id)
RETURNING id;

-- name: UpdateKpiCheckin :one
UPDATE kpi_checkins
SET value = @value::float8, note = sqlc.narg(note)::text, updated_by = @actor_id, version = version + 1
WHERE tenant_id = @tenant_id AND id = @id
RETURNING version;

-- name: DeleteKpiCheckin :execrows
DELETE FROM kpi_checkins
WHERE tenant_id = @tenant_id AND id = @id;

-- 409 kpi_has_checkins: a KPI's frequency cannot change once it has check-ins.
-- name: KpiHasCheckins :one
SELECT EXISTS (
    SELECT 1 FROM kpi_checkins c
    WHERE c.tenant_id = @tenant_id AND c.kpi_id = @kpi_id
) AS has_checkins;

-- 409 kpi_has_checkins: an objective's year cannot change while any of its KPIs (deleted ones
-- included: their check-ins stay) has check-ins. kpis_objective_any_idx + period key.
-- name: ObjectiveHasCheckins :one
SELECT EXISTS (
    SELECT 1
    FROM kpis k
    JOIN kpi_checkins c ON c.tenant_id = k.tenant_id AND c.kpi_id = k.id
    WHERE k.tenant_id = @tenant_id AND k.objective_id = @objective_id
) AS has_checkins;

-- Importer batch (UpsertKpiCheckinsLockedTx): the KPIs of a batch of check-ins, locked in id
-- order (the caller already holds their objectives FOR UPDATE). Only live KPIs.
-- name: LockKpisForCheckin :many
SELECT id, objective_id, actual_source, frequency, version
FROM kpis
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[]) AND deleted_at IS NULL
ORDER BY id
FOR UPDATE;

-- Importer batch: insert or replace many (kpi, period) values in ONE statement (the KPIs are
-- locked, so no other writer can insert the same period meanwhile). Returns per input row the
-- check-in id and, for a replaced row, its previous value and note (old is read from the
-- statement's snapshot, before the upsert). An empty note is stored as NULL. Input pairs must
-- be distinct.
-- name: UpsertKpiCheckinsBatch :many
WITH old AS (
    SELECT c.kpi_id, c.period_start, c.value::float8 AS value, c.note
    FROM kpi_checkins c
    WHERE c.tenant_id = @tenant_id AND c.kpi_id = ANY(@kpi_ids::uuid[])
      AND c.period_start = ANY(@period_starts::date[])
), up AS (
    INSERT INTO kpi_checkins (tenant_id, kpi_id, period_start, value, note, created_by, updated_by)
    SELECT @tenant_id, i.kpi_id, i.period_start, i.value, NULLIF(i.note, ''), @actor_id, @actor_id
    FROM (SELECT unnest(@kpi_ids::uuid[]) AS kpi_id, unnest(@period_starts::date[]) AS period_start,
                 unnest(@vals::float8[]) AS value, unnest(@notes::text[]) AS note) AS i
    ON CONFLICT (tenant_id, kpi_id, period_start) DO UPDATE
    SET value = EXCLUDED.value, note = EXCLUDED.note, updated_by = EXCLUDED.updated_by,
        version = kpi_checkins.version + 1
    RETURNING id, kpi_id, period_start
)
SELECT up.id, up.kpi_id, up.period_start, (o.kpi_id IS NOT NULL)::boolean AS replaced,
       COALESCE(o.value, 0)::float8 AS old_value, o.note AS old_note
FROM up
LEFT JOIN old o ON o.kpi_id = up.kpi_id AND o.period_start = up.period_start;

-- Importer batch: one version bump per touched KPI.
-- name: BumpKpiVersions :execrows
UPDATE kpis
SET version = version + 1
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[]) AND deleted_at IS NULL;
