package tasks

import (
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

// ErrVersionMismatch is 412 version_mismatch (stale If-Match).
var ErrVersionMismatch = apperr.New(apperr.ErrPrecondition, httpx.CodeVersionMismatch,
	"The resource was changed by someone else. Reload and retry.")

var (
	errParentConflict = ruleErr(apperr.ErrValidation, CodeTaskParentConflict, "kpi_id",
		"A task belongs to at most one KPI or project.")
	errTaskClosed = apperr.New(apperr.ErrConflict, CodeTaskClosed,
		"The task is done or rejected and can no longer be changed.")
	errTaskInReview = apperr.New(apperr.ErrConflict, CodeTaskInReview,
		"The task has a pending review.")
	errStatusTransition = apperr.New(apperr.ErrConflict, CodeInvalidStatusTransition,
		"This status change is not allowed. Other statuses change only through submit and review.")
	errProjectClosed = apperr.New(apperr.ErrConflict, CodeProjectClosed,
		"The project is completed or cancelled.")
	errDateRange = ruleErr(apperr.ErrValidation, CodeDateRangeInvalid, "due_date",
		"The due date must be on or after the start date.")
)

// ruleErr is a business-rule problem naming the offending request member.
func ruleErr(kind error, code, field, detail string) *apperr.Error {
	e := apperr.New(kind, code, detail)
	e.Fields = []apperr.FieldError{{Field: field, Code: "not_allowed", Message: detail}}
	return e
}

func fieldNotFound(field string) error {
	v := &apperr.ValidationError{}
	v.Add(field, "not_found", "The referenced item does not exist.")
	return v
}

// closed reports a final status (no further edits in phase 2).
func closed(status string) bool { return status == StatusDone || status == StatusRejected }

// asForbidden maps a hidden (404) decision to 403 for operations whose
// contract has no 404 (createTask), like org.CreateTeam.
func asForbidden(err error) error {
	if errors.Is(err, apperr.ErrNotFound) {
		return authz.Decision{Effect: authz.Deny}.Err()
	}
	return err
}

// requireKpiTaskWrite loads the KPI parent and authorizes adding/removing
// KPI tasks: tasks drive the KPI actual (tasks_done*), so only objective
// writers (division supervisor, manager, admin) or the KPI's PIC may do it,
// and a past-year objective is closed except for admins — exactly the
// ActionKpiUpdateActual rule. A KPI the caller cannot read is "not found".
func (s *Service) requireKpiTaskWrite(ctx context.Context, qq *q.Queries, p authz.Principal, kpiID uuid.UUID, divisionID *uuid.UUID) error {
	k, err := qq.TaskKpiParent(ctx, q.TaskKpiParentParams{TenantID: p.TenantID, ID: kpiID})
	isPIC := err == nil && k.PicID != nil && *k.PicID == p.UserID
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !p.CanReadDivision(k.DivisionID) && !isPIC) {
		return fieldNotFound("kpi_id")
	}
	if err != nil {
		return err
	}
	if divisionID != nil && k.DivisionID != *divisionID {
		return ruleErr(apperr.ErrValidation, CodeParentDivisionMismatch, "kpi_id", "The KPI belongs to another division.")
	}
	return asForbidden(authz.Require(ctx, authz.ActionKpiUpdateActual, authz.Resource{
		DivisionID: k.DivisionID, IsPIC: isPIC, PastYear: progress.IsPastYear(int(k.Year), s.Today()),
	}))
}

// requireKpiTaskRemove authorizes taking a task off its current KPI (delete):
// the ActionKpiUpdateActual rule as in requireKpiTaskWrite. A KPI that no
// longer exists imposes no rule; its rule errors are 403 (the task itself is
// readable, so no 404 and no kpi_id field error on a body-less request).
func (s *Service) requireKpiTaskRemove(ctx context.Context, qq *q.Queries, p authz.Principal, kpiID uuid.UUID) error {
	k, err := qq.TaskKpiParent(ctx, q.TaskKpiParentParams{TenantID: p.TenantID, ID: kpiID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	isPIC := k.PicID != nil && *k.PicID == p.UserID
	return asForbidden(authz.Require(ctx, authz.ActionKpiUpdateActual, authz.Resource{
		DivisionID: k.DivisionID, IsPIC: isPIC, PastYear: progress.IsPastYear(int(k.Year), s.Today()),
	}))
}

// checkProject validates a project parent: readable, same division, open.
func checkProject(ctx context.Context, qq *q.Queries, p authz.Principal, projectID, divisionID uuid.UUID) error {
	pr, err := qq.TaskProjectParent(ctx, q.TaskProjectParentParams{TenantID: p.TenantID, ID: projectID})
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !p.CanReadDivision(pr.DivisionID)) {
		return fieldNotFound("project_id")
	}
	if err != nil {
		return err
	}
	if pr.DivisionID != divisionID {
		return ruleErr(apperr.ErrValidation, CodeParentDivisionMismatch, "project_id", "The project belongs to another division.")
	}
	if pr.Status == "completed" || pr.Status == "cancelled" {
		return errProjectClosed
	}
	return nil
}

// requireProjectOpen refuses changes to a task of a completed or cancelled
// project (409 project_closed): its progress is frozen. FOR SHARE keeps the
// project from being closed concurrently. A deleted project imposes no rule.
func requireProjectOpen(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, projectID *uuid.UUID) error {
	if projectID == nil {
		return nil
	}
	pr, err := qq.TaskProjectParent(ctx, q.TaskProjectParentParams{TenantID: tenantID, ID: *projectID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if pr.Status == "completed" || pr.Status == "cancelled" {
		return errProjectClosed
	}
	return nil
}

func checkAssignee(ctx context.Context, qq *q.Queries, tenantID, divisionID uuid.UUID, assignee *uuid.UUID) error {
	if assignee == nil {
		return nil
	}
	ok, err := qq.TaskAssigneeInDivision(ctx, q.TaskAssigneeInDivisionParams{TenantID: tenantID, UserID: *assignee, DivisionID: divisionID})
	if err != nil {
		return err
	}
	if !ok {
		return ruleErr(apperr.ErrValidation, CodeAssigneeNotInDivision, "assignee_id",
			"The assignee must be an active member of the task's division.")
	}
	return nil
}

func checkDates(start, due *time.Time) error {
	if start != nil && due != nil && due.Before(*start) {
		return errDateRange
	}
	return nil
}

// Get returns a task with its checklist (J-S2). Review history is phase 3.
func (s *Service) Get(ctx context.Context, id uuid.UUID) (Task, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Task{}, err
	}
	var t Task
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		r, err := qq.GetTask(ctx, q.GetTaskParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionTaskRead, authz.Resource{DivisionID: r.DivisionID,
			IsAssignee: r.AssigneeID != nil && *r.AssigneeID == p.UserID, IsCreator: r.CreatedBy == p.UserID}); err != nil {
			return err
		}
		t, err = s.loadDetail(ctx, qq, p.TenantID, id)
		return err
	})
	return t, err
}

// CreateInput is a validated createTask body.
type CreateInput struct {
	DivisionID  uuid.UUID
	KpiID       *uuid.UUID
	ProjectID   *uuid.UUID
	Title       string
	Description *string
	Priority    string
	AssigneeID  *uuid.UUID
	StartDate   *time.Time
	DueDate     *time.Time
	Checklist   []string
}

// Create creates a KPI, project or standalone task with its initial
// checklist (idempotent, audited). Project and standalone tasks: any member
// of the division (Q6). KPI tasks: see requireKpiTaskWrite.
func (s *Service) Create(ctx context.Context, in CreateInput) (Task, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Task{}, err
	}
	if in.KpiID != nil && in.ProjectID != nil {
		return Task{}, errParentConflict
	}
	if err := checkDates(in.StartDate, in.DueDate); err != nil {
		return Task{}, err
	}
	var t Task
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if in.KpiID != nil {
			if err := s.requireKpiTaskWrite(ctx, qq, p, *in.KpiID, &in.DivisionID); err != nil {
				return err
			}
		} else if err := authz.Require(ctx, authz.ActionTaskCreate, authz.Resource{DivisionID: in.DivisionID}); err != nil {
			return asForbidden(err)
		}
		if _, err := qq.GetDivision(ctx, q.GetDivisionParams{TenantID: p.TenantID, ID: in.DivisionID}); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return fieldNotFound("division_id")
			}
			return err
		}
		var pos int32
		switch {
		case in.ProjectID != nil:
			if err := checkProject(ctx, qq, p, *in.ProjectID, in.DivisionID); err != nil {
				return err
			}
			if pos, err = qq.TaskNextProjectPosition(ctx, q.TaskNextProjectPositionParams{TenantID: p.TenantID, ProjectID: in.ProjectID}); err != nil {
				return err
			}
		case in.KpiID != nil:
			if pos, err = qq.TaskNextKpiPosition(ctx, q.TaskNextKpiPositionParams{TenantID: p.TenantID, KpiID: in.KpiID}); err != nil {
				return err
			}
		}
		pos = min(pos, MaxTaskPosition)
		if err := checkAssignee(ctx, qq, p.TenantID, in.DivisionID, in.AssigneeID); err != nil {
			return err
		}
		id, err := qq.CreateTask(ctx, q.CreateTaskParams{
			TenantID: p.TenantID, DivisionID: in.DivisionID, KpiID: in.KpiID, ProjectID: in.ProjectID,
			Title: in.Title, Description: ptrText(in.Description), AssigneeID: in.AssigneeID, Priority: in.Priority,
			StartDate: ptrDate(in.StartDate), DueDate: ptrDate(in.DueDate), Position: pos, CreatedBy: p.UserID,
		})
		if err != nil {
			return err
		}
		if len(in.Checklist) > 0 {
			if err := qq.InsertTaskChecklist(ctx, q.InsertTaskChecklistParams{TenantID: p.TenantID, TaskID: id, Titles: in.Checklist}); err != nil {
				return err
			}
		}
		if t, err = s.loadDetail(ctx, qq, p.TenantID, id); err != nil {
			return err
		}
		after := taskFields(t)
		after["checklist_count"] = len(in.Checklist)
		return audit.Record(ctx, tx, audit.Event{Action: "task.create", EntityType: audit.EntityTask, EntityID: id, After: after})
	})
	return t, err
}

// taskFields are the audited business fields of a task.
// The description is kept as length + digest only (no free text in audit).
func taskFields(t Task) audit.Fields {
	f := audit.Fields{
		"division_id": t.DivisionID.String(), "kpi_id": idStr(t.KpiID), "project_id": idStr(t.ProjectID),
		"title": t.Title, "status": t.Status, "priority": t.Priority,
		"assignee_id": idStr(t.AssigneeID), "start_date": dateStr(t.StartDate), "due_date": dateStr(t.DueDate),
		"position": t.Position, "version": t.Version,
	}
	audit.PutText(f, "description", t.Description)
	return f
}

func lockedFields(r q.LockTaskRow) audit.Fields {
	f := audit.Fields{
		"division_id": r.DivisionID.String(), "kpi_id": idStr(r.KpiID), "project_id": idStr(r.ProjectID),
		"title": r.Title, "status": r.Status, "priority": r.Priority,
		"assignee_id": idStr(r.AssigneeID), "start_date": dateStr(datePtr(r.StartDate)), "due_date": dateStr(datePtr(r.DueDate)),
		"position": r.Position, "version": r.Version,
	}
	audit.PutText(f, "description", textPtr(r.Description))
	return f
}

// Patch is a validated updateTask body; Set* report nullable members that
// were present (nil value = explicit null).
type Patch struct {
	Title          *string
	Description    *string
	SetDescription bool
	Priority       *string
	Status         *string
	AssigneeID     *uuid.UUID
	SetAssignee    bool
	KpiID          *uuid.UUID
	SetKpi         bool
	ProjectID      *uuid.UUID
	SetProject     bool
	StartDate      *time.Time
	SetStart       bool
	DueDate        *time.Time
	SetDue         bool
	Position       *int32
}

func sameID(a, b *uuid.UUID) bool {
	return (a == nil && b == nil) || (a != nil && b != nil && *a == *b)
}

// lockFor loads and locks a task, then authorizes action on it.
func lockFor(ctx context.Context, qq *q.Queries, p authz.Principal, id uuid.UUID, a authz.Action) (q.LockTaskRow, error) {
	cur, err := qq.LockTask(ctx, q.LockTaskParams{TenantID: p.TenantID, ID: id})
	if err != nil {
		return cur, notFoundIfNoRows(err)
	}
	return cur, authz.Require(ctx, a, authz.Resource{DivisionID: cur.DivisionID, IsCreator: cur.CreatedBy == p.UserID,
		IsAssignee: cur.AssigneeID != nil && *cur.AssigneeID == p.UserID})
}

// Update changes a task (If-Match; audited). Clients set only todo and
// in_progress, from todo, in_progress or revision; review/done/rejected
// change through submit and review (phase 3).
func (s *Service) Update(ctx context.Context, id uuid.UUID, version int32, in Patch) (Task, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Task{}, err
	}
	var t Task
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, err := lockFor(ctx, qq, p, id, authz.ActionTaskUpdate)
		if err != nil {
			return err
		}
		if cur.Version != version {
			return ErrVersionMismatch
		}
		if closed(cur.Status) {
			return errTaskClosed
		}
		// While a review is pending the submitted work is frozen: only the
		// position may change, so the approved work, assignee and KPI/project
		// credit are exactly what was submitted and routed (409 task_in_review).
		if cur.Status == StatusReview && (in.Title != nil || in.SetDescription || in.Priority != nil ||
			in.SetAssignee || in.SetKpi || in.SetProject || in.SetStart || in.SetDue) {
			return errTaskInReview
		}
		// No task edit in a completed/cancelled project (incl. moving out).
		if err := requireProjectOpen(ctx, qq, p.TenantID, cur.ProjectID); err != nil {
			return err
		}
		// The assignee alone changes only the work state (status, position).
		if in.Title != nil || in.SetDescription || in.Priority != nil || in.SetAssignee || in.SetKpi ||
			in.SetProject || in.SetStart || in.SetDue {
			if err := authz.Require(ctx, authz.ActionTaskManage, authz.Resource{
				DivisionID: cur.DivisionID, IsCreator: cur.CreatedBy == p.UserID,
			}); err != nil {
				return err
			}
		}
		m := q.UpdateTaskParams{
			TenantID: p.TenantID, ID: id, Version: version,
			KpiID: cur.KpiID, ProjectID: cur.ProjectID, Title: cur.Title, Description: cur.Description,
			Status: cur.Status, Priority: cur.Priority, AssigneeID: cur.AssigneeID,
			StartDate: cur.StartDate, DueDate: cur.DueDate, Position: cur.Position,
		}
		if in.Title != nil {
			m.Title = *in.Title
		}
		if in.SetDescription {
			m.Description = ptrText(in.Description)
		}
		if in.Priority != nil {
			m.Priority = *in.Priority
		}
		if in.Position != nil {
			m.Position = *in.Position
		}
		if in.Status != nil && *in.Status != cur.Status {
			switch cur.Status {
			case StatusTodo, StatusInProgress, StatusRevision:
				m.Status = *in.Status
			default:
				return errStatusTransition
			}
		}
		if in.SetKpi {
			m.KpiID = in.KpiID
		}
		if in.SetProject {
			m.ProjectID = in.ProjectID
		}
		if m.KpiID != nil && m.ProjectID != nil {
			return errParentConflict
		}
		// Moving a task onto or off a KPI changes the KPI's actual.
		if !sameID(m.KpiID, cur.KpiID) {
			for _, k := range []*uuid.UUID{cur.KpiID, m.KpiID} {
				if k == nil {
					continue
				}
				if err := s.requireKpiTaskWrite(ctx, qq, p, *k, &cur.DivisionID); err != nil {
					return err
				}
			}
		}
		if m.ProjectID != nil && !sameID(m.ProjectID, cur.ProjectID) {
			if err := checkProject(ctx, qq, p, *m.ProjectID, cur.DivisionID); err != nil {
				return err
			}
		}
		if in.SetAssignee {
			m.AssigneeID = in.AssigneeID
			if !sameID(m.AssigneeID, cur.AssigneeID) {
				if err := checkAssignee(ctx, qq, p.TenantID, cur.DivisionID, m.AssigneeID); err != nil {
					return err
				}
			}
		}
		if in.SetStart {
			m.StartDate = ptrDate(in.StartDate)
		}
		if in.SetDue {
			m.DueDate = ptrDate(in.DueDate)
		}
		if err := checkDates(datePtr(m.StartDate), datePtr(m.DueDate)); err != nil {
			return err
		}
		if _, err := qq.UpdateTask(ctx, m); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrVersionMismatch
			}
			return err
		}
		// Only the assignee tracks time: a reassignment ends the old timer.
		if !sameID(m.AssigneeID, cur.AssigneeID) {
			if err := StopTaskTimers(ctx, tx, qq, p.TenantID, id, "task_reassigned"); err != nil {
				return err
			}
		}
		if t, err = s.loadDetail(ctx, qq, p.TenantID, id); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Event{Action: "task.update", EntityType: audit.EntityTask, EntityID: id,
			Before: lockedFields(cur), After: taskFields(t)})
	})
	return t, err
}

// Delete soft-deletes a task (creator, division supervisor, manager,
// admin; optional If-Match; 409 task_in_review while a review is pending).
func (s *Service) Delete(ctx context.Context, id uuid.UUID, version int32, checkVersion bool) error {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, err := lockFor(ctx, qq, p, id, authz.ActionTaskDelete)
		if err != nil {
			return err
		}
		if checkVersion && cur.Version != version {
			return ErrVersionMismatch
		}
		if cur.Status == StatusReview {
			return errTaskInReview
		}
		if err := requireProjectOpen(ctx, qq, p.TenantID, cur.ProjectID); err != nil {
			return err
		}
		// Removing a KPI task changes the KPI actual: same rule as moving it
		// off the KPI (objective writers or PIC; past year closed except admin).
		if cur.KpiID != nil {
			if err := s.requireKpiTaskRemove(ctx, qq, p, *cur.KpiID); err != nil {
				return err
			}
		}
		if _, err := qq.SoftDeleteTask(ctx, q.SoftDeleteTaskParams{TenantID: p.TenantID, ID: id, Version: cur.Version}); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrVersionMismatch
			}
			return err
		}
		if err := StopTaskTimers(ctx, tx, qq, p.TenantID, id, "task_deleted"); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Event{Action: "task.delete", EntityType: audit.EntityTask, EntityID: id,
			Before: lockedFields(cur)})
	})
}
