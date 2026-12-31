package server_test

import (
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/platform/db"
	"github.com/palemo/palemo/api/internal/platform/db/q"
)

func TestProjectTaskCountsFollowTheDoneRule(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	div := f.seedDivision(t, f.tenant, "A")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	parent := f.seedTaskWork(t, f.tenant, div, f.admin, &staff)
	projects := []uuid.UUID{parent.project}
	number := 100
	for _, status := range []string{"todo", "done", "rejected"} {
		for _, required := range []bool{false, true} {
			for _, reviews := range [][]string{nil, {"approved"}, {"pending"}, {"revision_requested", "approved"}, {"approved", "revision_requested"}, {"approved", "withdrawn"}} {
				project, task, sub := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
				projects = append(projects, project)
				f.exec(t, f.tenant, `INSERT INTO projects (id, tenant_id, division_id, name, start_date, finish_date, created_by)
					VALUES ($1, $2, $3, $1::uuid::text, current_date, current_date + 30, $4)`, project, f.tenant, div, f.admin)
				for id, above := range map[uuid.UUID]*uuid.UUID{task: nil, sub: &parent.task} {
					number++
					f.exec(t, f.tenant, `INSERT INTO tasks (id, tenant_id, division_id, project_id, title, status, completed_at, review_required, parent_task_id, assignee_id, created_by, number)
						VALUES ($1, $2, $3, $4, 'T', $5::text, CASE WHEN $5::text = 'done' THEN now() END, $6, $7, $8, $9, $10)`,
						id, f.tenant, div, project, status, required, above, staff, f.admin, number)
				}
				for i, review := range reviews {
					f.exec(t, f.tenant, `INSERT INTO reviews (tenant_id, division_id, task_id, submission_no, assignee_id, submitted_by, status, reviewer_pool, decided_by, decided_at, notes)
						VALUES ($1, $2, $3, $4, $5, $5, $6::text, 'managers', CASE WHEN $6::text NOT IN ('pending', 'withdrawn') THEN $7::uuid END,
							CASE WHEN $6::text <> 'pending' THEN now() END, 'n')`, f.tenant, div, task, i+1, staff, review, f.admin)
				}
			}
		}
	}

	err := db.InTenantTx(t.Context(), f.db.App, f.tenant, func(tx pgx.Tx) error {
		got, err := q.New(tx).ProjectTaskCounts(t.Context(), q.ProjectTaskCountsParams{TenantID: f.tenant, ProjectIds: projects})
		if err != nil {
			return err
		}
		counted := map[uuid.UUID]q.ProjectTaskCountsRow{}
		done := 0
		for _, r := range got {
			counted[r.ProjectID] = r
			done += int(r.Done)
		}
		if done != 8 {
			t.Errorf("%d done tasks in all projects, want 8: six without a required review and two with a last approval", done)
		}
		rows, err := tx.Query(t.Context(), `SELECT project_id,
				count(*) FILTER (WHERE task_counts_total(status, parent_task_id) AND task_counts_done(status, review_required, tenant_id, id))::integer,
				count(*) FILTER (WHERE task_counts_total(status, parent_task_id))::integer
			FROM tasks WHERE project_id = ANY($1) AND deleted_at IS NULL GROUP BY project_id`, projects)
		if err != nil {
			return err
		}
		want, err := pgx.CollectRows(rows, pgx.RowToStructByPos[q.ProjectTaskCountsRow])
		for _, w := range want {
			if c := counted[w.ProjectID]; c.Done != w.Done || c.Total != w.Total {
				t.Errorf("project %s: %d of %d, the done rule says %d of %d", w.ProjectID, c.Done, c.Total, w.Done, w.Total)
			}
		}
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
}
