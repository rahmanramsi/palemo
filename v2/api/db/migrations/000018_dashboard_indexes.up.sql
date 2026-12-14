-- 000018 phase 5 dashboard + wave-5 carry-over indexes. Tables are small in v2 pre-release;
-- plain CREATE INDEX, built inside the migration transaction (see "wajib sebelum deploy pertama" in EXECUTION.md).

-- J-V3 workload: tasks completed in a week per division (done count per assignee).
CREATE INDEX tasks_division_completed_idx ON tasks (tenant_id, division_id, completed_at)
    INCLUDE (assignee_id)
    WHERE completed_at IS NOT NULL AND deleted_at IS NULL;

-- J-M4 durations: completed projects by completion time (type/division/dates covered).
CREATE INDEX projects_completed_idx ON projects (tenant_id, completed_at)
    INCLUDE (division_id, type, start_date, finish_date)
    WHERE status = 'completed' AND deleted_at IS NULL;
