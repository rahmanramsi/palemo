package tasks

import (
	"context"
	"errors"
	"slices"
	"strconv"
	"strings"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/audit"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/org"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/pagination"
	"github.com/palemo/palemo/api/internal/tasknum"
)

const (
	CodeSubtaskDepthExceeded  = "subtask_depth_exceeded"
	CodeSubtaskCycle          = "subtask_cycle"
	CodeSubtaskContextLocked  = "subtask_context_locked"
	CodeSubtaskParentArchived = "subtask_parent_archived"
	MaxSubtasksInDetail       = 50
)

var (
	errSubtaskDepth = ruleErr(apperr.ErrValidation, CodeSubtaskDepthExceeded, "parent_task_id",
		"Sub-tasks can only be one level deep.")
	errSubtaskCycle = ruleErr(apperr.ErrValidation, CodeSubtaskCycle, "parent_task_id",
		"A task can’t be its own parent.")
	errSubtaskParentArchived = ruleErr(apperr.ErrValidation, CodeSubtaskParentArchived, "parent_task_id",
		"An archived task can’t be a parent.")
)

func errSubtaskContext(field string) error {
	return ruleErr(apperr.ErrValidation, CodeSubtaskContextLocked, field,
		"A sub-task always has the KPI and project of its parent.")
}

func lockReadableParent(ctx context.Context, qq *q.Queries, p authz.Principal, parentID, divisionID uuid.UUID) (q.TaskParentForSubtaskRow, error) {
	r, err := qq.TaskParentForSubtask(ctx, q.TaskParentForSubtaskParams{TenantID: p.TenantID, ID: parentID})
	if errors.Is(err, pgx.ErrNoRows) {
		return r, fieldNotFound("parent_task_id")
	}
	if err != nil {
		return r, err
	}
	if r.DivisionID != divisionID || !parentReadable(ctx, qq, p, parentID, r.DivisionID, r.CreatedBy) {
		return r, fieldNotFound("parent_task_id")
	}
	return r, nil
}

func parentReadable(ctx context.Context, qq *q.Queries, p authz.Principal, id, divisionID, createdBy uuid.UUID) bool {
	if !p.CanReadDivision(divisionID) {
		return false
	}
	pics, err := picIDs(ctx, qq, p.TenantID, id)
	if err != nil {
		return false
	}
	return authz.Require(ctx, authz.ActionTaskRead, authz.Resource{DivisionID: divisionID,
		IsAssignee: slices.Contains(pics, p.UserID), IsCreator: createdBy == p.UserID}) == nil
}

func subtaskFilterHash(divisionID, parentID uuid.UUID, statuses []string) string {
	sorted := slices.Clone(statuses)
	slices.Sort(sorted)
	return pagination.FilterHash("tasks:subtasks_number_id", pagination.Filters{
		"division_id": divisionID.String(), "parent_id": parentID.String(), "status": strings.Join(sorted, ","),
	})
}

func (s *Service) listSubtasks(ctx context.Context, qq *q.Queries, tenantID, divisionID, parentID uuid.UUID, statuses []string, lq org.ListQuery) (pagination.Page[Task], error) {
	fh := subtaskFilterHash(divisionID, parentID, statuses)
	if len(statuses) == 0 {
		statuses = allStatuses
	}
	key := func(r taskRow) ([]string, uuid.UUID) { return []string{strconv.FormatInt(r.Number, 10)}, r.ID }
	fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]taskRow, error) {
		n := int64(-1)
		if after != nil {
			if len(after) != 1 {
				return nil, pagination.ErrInvalidCursor
			}
			var err error
			if n, err = parseInt(after[0], 64); err != nil {
				return nil, err
			}
		}
		if backward {
			rs, err := qq.ListSubtasksBefore(ctx, q.ListSubtasksBeforeParams{TenantID: tenantID, ParentID: &parentID, DivisionID: divisionID,
				Statuses: statuses, BeforeNumber: n, BeforeID: id, RowLimit: limit})
			return convRows(rs, func(r q.ListSubtasksBeforeRow) taskRow { return taskRow(r) }), err
		}
		rs, err := qq.ListSubtasks(ctx, q.ListSubtasksParams{TenantID: tenantID, ParentID: &parentID, DivisionID: divisionID,
			Statuses: statuses, AfterNumber: n, AfterID: id, RowLimit: limit})
		return convRows(rs, func(r q.ListSubtasksRow) taskRow { return taskRow(r) }), err
	}
	page, err := pagination.Keyset(lq.Cursor, lq.Limit, fh, key, nil, fetch)
	if err != nil {
		return pagination.Page[Task]{}, err
	}
	out := pagination.MapPage(page, s.taskFrom)
	return out, s.attachAssignees(ctx, qq, tenantID, out.Items)
}

func (s *Service) visibleParent(ctx context.Context, qq *q.Queries, p authz.Principal, parentID, divisionID uuid.UUID) (bool, error) {
	r, err := qq.TaskSubtaskParentRef(ctx, q.TaskSubtaskParentRefParams{TenantID: p.TenantID, ID: parentID})
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return r.DivisionID == divisionID && parentReadable(ctx, qq, p, parentID, r.DivisionID, r.CreatedBy), nil
}

func attachSubtaskProgress(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, ts []Task) error {
	ids := make([]uuid.UUID, 0, len(ts))
	for _, t := range ts {
		if t.ParentTaskID == nil {
			ids = append(ids, t.ID)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := qq.SubtaskProgress(ctx, q.SubtaskProgressParams{TenantID: tenantID, Ids: ids})
	if err != nil {
		return err
	}
	by := make(map[uuid.UUID]q.SubtaskProgressRow, len(rows))
	for _, r := range rows {
		by[r.TaskID] = r
	}
	for i := range ts {
		if r, ok := by[ts[i].ID]; ok {
			ts[i].SubtaskDone, ts[i].SubtaskTotal, ts[i].HasSubtasks = r.Done, r.Total, r.AllSubtasks > 0
		}
	}
	return nil
}

func (s *Service) loadParentRef(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, t *Task) error {
	p, ok := authz.PrincipalFrom(ctx)
	if t.ParentTaskID == nil || !ok {
		return nil
	}
	r, err := qq.TaskParentSummary(ctx, q.TaskParentSummaryParams{TenantID: tenantID, ID: *t.ParentTaskID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if r.DivisionID != t.DivisionID || !parentReadable(ctx, qq, p, r.ID, r.DivisionID, r.CreatedBy) {
		return nil
	}
	t.Parent = &ParentRef{ID: r.ID, Key: tasknum.Key(r.TaskPrefix, r.Number), Title: r.Title}
	return nil
}

func (s *Service) loadSubtasks(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, t *Task) error {
	t.Subtasks = []Task{}
	if t.ParentTaskID != nil {
		return nil
	}
	page, err := s.listSubtasks(ctx, qq, tenantID, t.DivisionID, t.ID, nil, org.ListQuery{Limit: MaxSubtasksInDetail})
	if err != nil {
		return err
	}
	t.Subtasks, t.SubtasksNextCursor = page.Items, page.NextCursor
	return nil
}

func (s *Service) cascadeSubtaskContext(ctx context.Context, tx pgx.Tx, qq *q.Queries, p authz.Principal, parent q.LockTaskRow, kpiID, projectID *uuid.UUID, undo *contextMove) error {
	tenantID, parentID := p.TenantID, parent.ID
	var columns map[uuid.UUID]uuid.UUID
	if undo != nil {
		var err error
		if columns, err = undo.restoreSubtasks(ctx, qq, p, parentID); err != nil {
			return err
		}
	}
	rows, err := qq.CascadeSubtaskContext(ctx, q.CascadeSubtaskContextParams{TenantID: tenantID, ParentID: &parentID, KpiID: kpiID, ProjectID: projectID})
	if err != nil {
		return err
	}
	restored, err := restoreSubtaskColumns(ctx, qq, tenantID, columns)
	if err != nil {
		return err
	}
	for _, r := range rows {
		before := audit.Fields{"kpi_id": idStr(r.BeforeKpiID), "project_id": idStr(r.BeforeProjectID), "version": r.BeforeVersion}
		after := audit.Fields{"kpi_id": idStr(kpiID), "project_id": idStr(projectID),
			"version": r.Version, "parent_task_id": parentID.String()}
		before[auditBoardColumn], after[auditBoardColumn] = idStr(r.BeforeBoardColumnID), nil
		if slices.Contains(restored, r.ID) {
			after[auditBoardColumn] = columns[r.ID].String()
		}
		if err := audit.Record(ctx, tx, audit.Event{Action: "task.update", EntityType: audit.EntityTask, EntityID: r.ID,
			Before: before, After: after}); err != nil {
			return err
		}
		if r.HasPendingReview {
			moved := q.LockTaskRow{ID: r.ID, DivisionID: r.DivisionID, KpiID: kpiID, ProjectID: projectID}
			if err := s.reroutePending(ctx, tx, qq, tenantID, moved, r.AssigneeID, nil, nil); err != nil {
				return err
			}
		}
	}
	return nil
}

func restoreSubtaskColumns(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, columns map[uuid.UUID]uuid.UUID) ([]uuid.UUID, error) {
	if len(columns) == 0 {
		return nil, nil
	}
	in := q.RestoreTaskBoardColumnsParams{TenantID: tenantID}
	for task, column := range columns {
		in.TaskIds, in.ColumnIds = append(in.TaskIds, task), append(in.ColumnIds, column)
	}
	return qq.RestoreTaskBoardColumns(ctx, in)
}

func releaseSubtasks(ctx context.Context, tx pgx.Tx, qq *q.Queries, tenantID, parentID uuid.UUID) error {
	rows, err := qq.ReleaseSubtasks(ctx, q.ReleaseSubtasksParams{TenantID: tenantID, ParentID: &parentID})
	if err != nil {
		return err
	}
	for _, r := range rows {
		if !r.Live {
			continue
		}
		if err := audit.Record(ctx, tx, audit.Event{Action: "task.parent", EntityType: audit.EntityTask, EntityID: r.ID,
			Before: audit.Fields{"parent_task_id": parentID.String(), "version": r.BeforeVersion},
			After:  audit.Fields{"parent_task_id": nil, "version": r.Version}}); err != nil {
			return err
		}
		if r.WasArchivedWithParent {
			if err := auditSubtaskArchive(ctx, tx, r.ID, false, r.Version); err != nil {
				return err
			}
		}
	}
	return nil
}

func auditSubtaskArchive(ctx context.Context, tx pgx.Tx, id uuid.UUID, archived bool, version int32) error {
	action := "task.unarchive"
	if archived {
		action = "task.archive"
	}
	return audit.Record(ctx, tx, audit.Event{Action: action, EntityType: audit.EntityTask, EntityID: id,
		Before: audit.Fields{"archived": !archived, "version": version - 1},
		After:  audit.Fields{"archived": archived, "version": version, "with_parent": true}})
}

func ArchiveSubtasksWithParent(ctx context.Context, tx pgx.Tx, tenantID, parentID, actorID uuid.UUID) error {
	rows, err := q.New(tx).ArchiveSubtasksWithParent(ctx, q.ArchiveSubtasksWithParentParams{TenantID: tenantID,
		ParentID: &parentID, ActorID: actorID})
	if err != nil {
		return err
	}
	for _, r := range rows {
		if err := auditSubtaskArchive(ctx, tx, r.ID, true, r.Version); err != nil {
			return err
		}
	}
	return nil
}

func RestoreSubtasksWithParent(ctx context.Context, tx pgx.Tx, tenantID, parentID uuid.UUID) error {
	rows, err := q.New(tx).UnarchiveSubtasksOfParent(ctx, q.UnarchiveSubtasksOfParentParams{TenantID: tenantID, ParentID: &parentID})
	if err != nil {
		return err
	}
	for _, r := range rows {
		if err := auditSubtaskArchive(ctx, tx, r.ID, false, r.Version); err != nil {
			return err
		}
	}
	return nil
}

func RearchiveSubtasksWithParent(ctx context.Context, tx pgx.Tx, in q.RearchiveSubtasksOfParentParams) error {
	rows, err := q.New(tx).RearchiveSubtasksOfParent(ctx, in)
	if err != nil {
		return err
	}
	for _, r := range rows {
		if err := auditSubtaskArchive(ctx, tx, r.ID, true, r.Version); err != nil {
			return err
		}
	}
	return nil
}

func (s *Service) listChildren(ctx context.Context, p authz.Principal, divisionID, parentID uuid.UUID, statuses []string, lq org.ListQuery) (pagination.Page[Task], error) {
	var out pagination.Page[Task]
	err := s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := liveDivision(ctx, qq, p.TenantID, divisionID); err != nil {
			return err
		}
		visible, err := s.visibleParent(ctx, qq, p, parentID, divisionID)
		if err != nil {
			return err
		}
		if !visible {
			out = pagination.Page[Task]{Items: []Task{}}
			_, err := pagination.Decode(lq.Cursor, subtaskFilterHash(divisionID, parentID, statuses))
			return err
		}
		out, err = s.listSubtasks(ctx, qq, p.TenantID, divisionID, parentID, statuses, lq)
		return err
	})
	return out, err
}

type parentLock struct {
	row q.TaskParentForSubtaskRow
	err error
}

func (s *Service) lockNewParent(ctx context.Context, qq *q.Queries, p authz.Principal, id uuid.UUID, in Patch) (parentLock, error) {
	if !in.SetParent || in.ParentTaskID == nil || *in.ParentTaskID == id {
		return parentLock{}, nil
	}
	ref, err := qq.TaskSubtaskParentRef(ctx, q.TaskSubtaskParentRefParams{TenantID: p.TenantID, ID: id})
	if err != nil {
		return parentLock{}, notFoundIfNoRows(err)
	}
	if _, err := authz.DivisionScope(ctx, ref.DivisionID); err != nil {
		return parentLock{}, err
	}
	row, err := lockReadableParent(ctx, qq, p, *in.ParentTaskID, ref.DivisionID)
	var v *apperr.ValidationError
	if err != nil && !errors.As(err, &v) {
		return parentLock{}, err
	}
	return parentLock{row: row, err: err}, nil
}

func applyParentContext(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, cur q.LockTaskRow, np parentLock, in *Patch) error {
	if in.SetParent && in.ParentTaskID != nil {
		if *in.ParentTaskID == cur.ID {
			return errSubtaskCycle
		}
		if np.err != nil {
			return np.err
		}
		if np.row.Archived {
			return errSubtaskParentArchived
		}
		if np.row.ParentTaskID != nil {
			return errSubtaskDepth
		}
		has, err := qq.TaskHasSubtasks(ctx, q.TaskHasSubtasksParams{TenantID: tenantID, ID: &cur.ID})
		if err != nil {
			return err
		}
		if has {
			return errSubtaskDepth
		}
		if in.SetKpi && !sameID(in.KpiID, np.row.KpiID) {
			return errSubtaskContext("kpi_id")
		}
		if in.SetProject && !sameID(in.ProjectID, np.row.ProjectID) {
			return errSubtaskContext("project_id")
		}
		in.KpiID, in.SetKpi = np.row.KpiID, true
		in.ProjectID, in.SetProject = np.row.ProjectID, true
		return nil
	}
	if !in.SetParent && cur.ParentTaskID != nil {
		if in.SetKpi && !sameID(in.KpiID, cur.KpiID) {
			return errSubtaskContext("kpi_id")
		}
		if in.SetProject && !sameID(in.ProjectID, cur.ProjectID) {
			return errSubtaskContext("project_id")
		}
	}
	return nil
}

func setParent(ctx context.Context, tx pgx.Tx, qq *q.Queries, tenantID uuid.UUID, cur q.LockTaskRow, in Patch) error {
	if !in.SetParent || sameID(in.ParentTaskID, cur.ParentTaskID) {
		return nil
	}
	if _, err := qq.TaskSetParent(ctx, q.TaskSetParentParams{TenantID: tenantID, ID: cur.ID, ParentTaskID: in.ParentTaskID}); err != nil {
		return err
	}
	if err := audit.Record(ctx, tx, audit.Event{Action: "task.parent", EntityType: audit.EntityTask, EntityID: cur.ID,
		Before: audit.Fields{"parent_task_id": idStr(cur.ParentTaskID), "version": cur.Version},
		After:  audit.Fields{"parent_task_id": idStr(in.ParentTaskID), "version": cur.Version + 1}}); err != nil {
		return err
	}
	if cur.ArchivedWithParent {
		return auditSubtaskArchive(ctx, tx, cur.ID, false, cur.Version+1)
	}
	return nil
}
