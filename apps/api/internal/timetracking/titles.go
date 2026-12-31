package timetracking

import (
	"context"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/authz"
)

const sqlDivisionsOfTasks = `SELECT id, division_id FROM tasks WHERE tenant_id = $1 AND id = ANY($2::uuid[])`

func blankUnreadableTitles(ctx context.Context, tx pgx.Tx, p authz.Principal, entries []Entry) error {
	if p.SeesAllDivisions() || len(entries) == 0 {
		return nil
	}
	tasks := make([]uuid.UUID, 0, len(entries))
	for _, e := range entries {
		tasks = append(tasks, e.TaskID)
	}
	rows, err := tx.Query(ctx, sqlDivisionsOfTasks, p.TenantID, tasks)
	if err != nil {
		return err
	}
	readable := map[uuid.UUID]bool{}
	var task, division uuid.UUID
	if _, err := pgx.ForEachRow(rows, []any{&task, &division}, func() error {
		readable[task] = p.CanReadDivision(division)
		return nil
	}); err != nil {
		return err
	}
	for i := range entries {
		if !readable[entries[i].TaskID] {
			entries[i].TaskTitle = ""
		}
	}
	return nil
}

func blankUnreadableTitle(ctx context.Context, tx pgx.Tx, p authz.Principal, e *Entry) error {
	one := []Entry{*e}
	err := blankUnreadableTitles(ctx, tx, p, one)
	*e = one[0]
	return err
}
