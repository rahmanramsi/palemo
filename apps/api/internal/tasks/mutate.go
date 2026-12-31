package tasks

import (
	"context"
	"errors"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/audit"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/collab"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/httpx"
	"github.com/palemo/palemo/api/internal/progress"
	"github.com/palemo/palemo/api/internal/tasknum"
)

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
	errColumnStatusMismatch = ruleErr(apperr.ErrValidation, CodeInvalidStatusTransition, "status",
		"The status must match the category of the board column.")
)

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

func closed(status string) bool { return status == StatusDone || status == StatusRejected }

func patchableStatus(status string) bool {
	switch status {
	case StatusBacklog, StatusTodo, StatusInProgress, StatusBlocked:
		return true
	}
	return false
}

func asForbidden(err error) error {
	if errors.Is(err, apperr.ErrNotFound) {
		return authz.Decision{Effect: authz.Deny}.Err()
	}
	return err
}

func (s *Service) requireKpiTaskCreate(ctx context.Context, qq *q.Queries, p authz.Principal, kpiID uuid.UUID, divisionID *uuid.UUID) error {
	return s.requireKpiAction(ctx, qq, p, authz.ActionTaskLinkKpi, kpiID, divisionID)
}

func (s *Service) requireKpiAction(ctx context.Context, qq *q.Queries, p authz.Principal, a authz.Action, kpiID uuid.UUID, divisionID *uuid.UUID) error {
	k, err := qq.TaskKpiParent(ctx, q.TaskKpiParentParams{TenantID: p.TenantID, ID: kpiID})
	isPIC := err == nil && slices.Contains(k.PicIds, p.UserID)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !p.CanReadDivision(k.DivisionID)) {
		return fieldNotFound("kpi_id")
	}
	if err != nil {
		return err
	}
	if divisionID != nil && k.DivisionID != *divisionID {
		return ruleErr(apperr.ErrValidation, CodeParentDivisionMismatch, "kpi_id", "The KPI belongs to another division.")
	}
	return asForbidden(authz.Require(ctx, a, authz.Resource{
		DivisionID: k.DivisionID, IsPIC: isPIC, PastYear: progress.IsPastYear(int(k.Year), s.Today()),
	}))
}

func (s *Service) requireOpenKpiYear(ctx context.Context, qq *q.Queries, p authz.Principal, kpiID uuid.UUID) error {
	k, err := qq.TaskKpiParent(ctx, q.TaskKpiParentParams{TenantID: p.TenantID, ID: kpiID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if progress.IsPastYear(int(k.Year), s.Today()) && !p.IsAdmin() {
		return authz.Decision{Effect: authz.Deny, Code: authz.CodeObjectiveYearClosed}.Err()
	}
	return nil
}

func requireKpiTaskRemove(ctx context.Context, qq *q.Queries, p authz.Principal, cur q.LockTaskRow, today time.Time) error {
	k, err := qq.TaskKpiParent(ctx, q.TaskKpiParentParams{TenantID: p.TenantID, ID: *cur.KpiID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	return authz.Require(ctx, authz.ActionTaskDelete, authz.Resource{DivisionID: cur.DivisionID,
		IsCreator: cur.CreatedBy == p.UserID, PastYear: progress.IsPastYear(int(k.Year), today)})
}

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

func checkDates(start, due *time.Time) error {
	if start != nil && due != nil && due.Before(*start) {
		return errDateRange
	}
	return nil
}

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
		if _, err := authz.DivisionScope(ctx, r.DivisionID); err != nil {
			return err
		}
		pics, err := picIDs(ctx, qq, p.TenantID, id)
		if err != nil {
			return err
		}
		if err := authz.Require(ctx, authz.ActionTaskRead, authz.Resource{DivisionID: r.DivisionID,
			IsAssignee: slices.Contains(pics, p.UserID), IsCreator: r.CreatedBy == p.UserID}); err != nil {
			return err
		}
		t, err = s.loadDetail(ctx, qq, p.TenantID, id)
		return err
	})
	return t, err
}

type CreateInput struct {
	DivisionID     uuid.UUID
	KpiID          *uuid.UUID
	ProjectID      *uuid.UUID
	Title          string
	Description    *string
	Priority       string
	AssigneeID     *uuid.UUID
	AssigneeIDs    []uuid.UUID
	ReviewerIDs    []uuid.UUID
	StartDate      *time.Time
	DueDate        *time.Time
	ReviewRequired *bool
	Status         *string
	BoardColumnID  *uuid.UUID
	ParentTaskID   *uuid.UUID
}

var errAssigneeConflict = ruleErr(apperr.ErrValidation, CodeAssigneeConflict, "assignee_id",
	"assignee_id must be the first entry of assignee_ids.")

func mergePICs(legacy *uuid.UUID, setLegacy bool, list []uuid.UUID, setList bool, current []uuid.UUID) ([]uuid.UUID, error) {
	switch {
	case setList:
		if setLegacy && (legacy == nil) != (len(list) == 0) || setLegacy && legacy != nil && list[0] != *legacy {
			return nil, errAssigneeConflict
		}
		return list, nil
	case setLegacy:
		if legacy == nil {
			return []uuid.UUID{}, nil
		}
		if !slices.Contains(current, *legacy) {
			return append([]uuid.UUID{*legacy}, current[min(1, len(current)):]...), nil
		}
		others := slices.DeleteFunc(slices.Clone(current), func(id uuid.UUID) bool { return id == *legacy })
		return append([]uuid.UUID{*legacy}, others...), nil
	}
	return current, nil
}

func primaryOf(pics []uuid.UUID) *uuid.UUID {
	if len(pics) == 0 {
		return nil
	}
	id := pics[0]
	return &id
}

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
	if _, err := authz.DivisionScope(ctx, in.DivisionID); err != nil {
		return Task{}, err
	}
	var t Task
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if in.ParentTaskID != nil {
			par, err := lockReadableParent(ctx, qq, p, *in.ParentTaskID, in.DivisionID)
			if err != nil {
				return err
			}
			if par.Archived {
				return errSubtaskParentArchived
			}
			if par.ParentTaskID != nil {
				return errSubtaskDepth
			}
			if in.KpiID != nil && !sameID(in.KpiID, par.KpiID) {
				return errSubtaskContext("kpi_id")
			}
			if in.ProjectID != nil && !sameID(in.ProjectID, par.ProjectID) {
				return errSubtaskContext("project_id")
			}
			in.KpiID, in.ProjectID = par.KpiID, par.ProjectID
		}
		if in.KpiID == nil {
			if err := authz.Require(ctx, authz.ActionTaskCreate, authz.Resource{DivisionID: in.DivisionID}); err != nil {
				return asForbidden(err)
			}
		}
		number, err := tasknum.Claim(ctx, qq, p.TenantID, in.DivisionID, 1)
		if errors.Is(err, tasknum.ErrDivisionGone) {
			return fieldNotFound("division_id")
		}
		if err != nil {
			return err
		}
		if in.KpiID != nil {
			if err := s.requireKpiTaskCreate(ctx, qq, p, *in.KpiID, &in.DivisionID); err != nil {
				return err
			}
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
		pics, err := mergePICs(in.AssigneeID, in.AssigneeID != nil, in.AssigneeIDs, in.AssigneeIDs != nil, nil)
		if err != nil {
			return err
		}
		field := "assignee_ids"
		if in.AssigneeIDs == nil {
			field = "assignee_id"
		}
		if err := checkAssignees(ctx, qq, p.TenantID, in.DivisionID, pics, field); err != nil {
			return err
		}
		if len(in.ReviewerIDs) > 0 {
			if err := requireSetReviewers(ctx, in.DivisionID); err != nil {
				return asForbidden(err)
			}
			if err := checkReviewers(ctx, qq, p, in.DivisionID, in.ReviewerIDs, nil, pics); err != nil {
				return err
			}
		}
		reviewRequired, reviewBy := in.ReviewRequired != nil && *in.ReviewRequired, (*uuid.UUID)(nil)
		if reviewRequired {
			reviewBy = &p.UserID
		}
		status, err := createStatus(ctx, qq, p.TenantID, in)
		if err != nil {
			return err
		}
		id, err := qq.CreateTask(ctx, q.CreateTaskParams{
			TenantID: p.TenantID, DivisionID: in.DivisionID, KpiID: in.KpiID, ProjectID: in.ProjectID,
			Title: in.Title, Description: ptrText(in.Description), AssigneeID: primaryOf(pics), Priority: in.Priority,
			StartDate: ptrDate(in.StartDate), DueDate: ptrDate(in.DueDate), Position: pos, CreatedBy: p.UserID,
			ReviewRequired: reviewRequired, ReviewRequiredBy: reviewBy, Status: status, BoardColumnID: in.BoardColumnID,
			Number: number, ParentTaskID: in.ParentTaskID,
		})
		if err != nil {
			return err
		}
		if err := writeAssignees(ctx, qq, p.TenantID, id, pics); err != nil {
			return err
		}
		if err := writeReviewers(ctx, qq, p.TenantID, id, in.ReviewerIDs); err != nil {
			return err
		}
		if err := s.notifyPeople(ctx, tx, p, id, nil, pics, nil, in.ReviewerIDs); err != nil {
			return err
		}
		if t, err = s.loadDetail(ctx, qq, p.TenantID, id); err != nil {
			return err
		}
		after := taskFields(t)
		after["number"] = t.Number
		if err := audit.Record(ctx, tx, audit.Event{Action: "task.create", EntityType: audit.EntityTask, EntityID: id, After: after}); err != nil {
			return err
		}
		var open func(ctx context.Context, tx pgx.Tx, taskID uuid.UUID) error
		switch {
		case status == StatusReview:
			open = s.SubmitReview
		case status == StatusDone && reviewRequired:
			open = s.OpenReview
		}
		if open == nil && status == StatusReview {
			return errors.New("tasks: review submission is not configured")
		}
		if open == nil {
			return nil
		}
		if err := open(ctx, tx, id); err != nil {
			return err
		}
		t, err = s.loadDetail(ctx, qq, p.TenantID, id)
		return err
	})
	return t, err
}

func taskFields(t Task) audit.Fields {
	f := audit.Fields{
		"division_id": t.DivisionID.String(), "kpi_id": idStr(t.KpiID), "project_id": idStr(t.ProjectID),
		"title": t.Title, "status": t.Status, "priority": t.Priority,
		"assignee_id": idStr(t.AssigneeID), "start_date": dateStr(t.StartDate), "due_date": dateStr(t.DueDate),
		"position": t.Position, "version": t.Version, "review_required": t.ReviewRequired,
		"parent_task_id": idStr(t.ParentTaskID),
	}
	audit.PutText(f, "description", t.Description)
	f["assignee_ids"] = idStrs(t.AssigneeIDs())
	f["reviewer_ids"] = []string{}
	if t.ReviewerSource == "task" {
		ids := make([]uuid.UUID, 0, len(t.Reviewers))
		for _, r := range t.Reviewers {
			ids = append(ids, r.ID)
		}
		f["reviewer_ids"] = idStrs(ids)
	}
	return f
}

func lockedFields(r q.LockTaskRow) audit.Fields {
	f := audit.Fields{
		"division_id": r.DivisionID.String(), "kpi_id": idStr(r.KpiID), "project_id": idStr(r.ProjectID),
		"title": r.Title, "status": r.Status, "priority": r.Priority,
		"assignee_id": idStr(r.AssigneeID), "start_date": dateStr(datePtr(r.StartDate)), "due_date": dateStr(datePtr(r.DueDate)),
		"position": r.Position, "version": r.Version, "review_required": r.ReviewRequired,
		"parent_task_id": idStr(r.ParentTaskID),
	}
	audit.PutText(f, "description", textPtr(r.Description))
	return f
}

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
	AssigneeIDs    []uuid.UUID
	SetAssignees   bool
	ReviewerIDs    []uuid.UUID
	SetReviewers   bool
	ReviewRequired *bool
	ParentTaskID   *uuid.UUID
	SetParent      bool

	UndoContextChange bool
}

func (in Patch) changesFrozenSubmittedWork() bool {
	return in.Title != nil || in.SetDescription || in.Priority != nil ||
		in.SetAssignee || in.SetAssignees || in.SetKpi || in.SetProject || in.SetStart || in.SetDue || in.SetParent
}

func sameID(a, b *uuid.UUID) bool {
	return (a == nil && b == nil) || (a != nil && b != nil && *a == *b)
}

func lockFor(ctx context.Context, qq *q.Queries, p authz.Principal, id uuid.UUID, a authz.Action) (q.LockTaskRow, []uuid.UUID, error) {
	cur, err := qq.LockTask(ctx, q.LockTaskParams{TenantID: p.TenantID, ID: id})
	if err != nil {
		return cur, nil, notFoundIfNoRows(err)
	}
	if _, err := authz.DivisionScope(ctx, cur.DivisionID); err != nil {
		return cur, nil, err
	}
	pics, err := picIDs(ctx, qq, p.TenantID, id)
	if err != nil {
		return cur, nil, err
	}
	return cur, pics, authz.Require(ctx, a, authz.Resource{DivisionID: cur.DivisionID, IsCreator: cur.CreatedBy == p.UserID,
		IsAssignee: slices.Contains(pics, p.UserID)})
}

func (s *Service) Update(ctx context.Context, id uuid.UUID, version int32, in Patch) (Task, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Task{}, err
	}
	var t Task
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if in.SetAssignee || in.SetAssignees || in.SetReviewers {
			if err := holdMembersBeforeTaskToKeepLockOrder(ctx, qq, p.TenantID, id); err != nil {
				return err
			}
		}
		newParent, err := s.lockNewParent(ctx, qq, p, id, in)
		if err != nil {
			return err
		}
		cur, curPICs, err := lockFor(ctx, qq, p, id, authz.ActionTaskUpdate)
		if err != nil {
			return err
		}
		curReviewers, err := qq.TaskReviewerIDs(ctx, q.TaskReviewerIDsParams{TenantID: p.TenantID, TaskID: id})
		if err != nil {
			return err
		}
		before := lockedFields(cur)
		before["assignee_ids"], before["reviewer_ids"] = idStrs(curPICs), idStrs(curReviewers)
		if cur.Version != version {
			return ErrVersionMismatch
		}
		if closed(cur.Status) {
			return errTaskClosed
		}
		if cur.Status == StatusReview && in.changesFrozenSubmittedWork() {
			return errTaskInReview
		}
		if err := requireProjectOpen(ctx, qq, p.TenantID, cur.ProjectID); err != nil {
			return err
		}
		if in.UndoContextChange && (in.ReviewRequired != nil || in.SetParent) {
			return errUndoAlone
		}
		if in.SetParent {
			if err := authz.Require(ctx, authz.ActionTaskManage, authz.Resource{
				DivisionID: cur.DivisionID, IsCreator: cur.CreatedBy == p.UserID,
			}); err != nil {
				return err
			}
		}
		if err := applyParentContext(ctx, qq, p.TenantID, cur, newParent, &in); err != nil {
			return err
		}
		m := q.UpdateTaskParams{
			TenantID: p.TenantID, ID: id, Version: version,
			KpiID: cur.KpiID, ProjectID: cur.ProjectID, Title: cur.Title, Description: cur.Description,
			Status: cur.Status, Priority: cur.Priority, AssigneeID: cur.AssigneeID,
			StartDate: cur.StartDate, DueDate: cur.DueDate, Position: cur.Position,
			ReviewRequired: cur.ReviewRequired, ReviewRequiredBy: cur.ReviewRequiredBy,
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
			if !patchableStatus(cur.Status) || !patchableStatus(*in.Status) {
				return errStatusTransition
			}
			m.Status = *in.Status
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
		contextChanged := !sameID(m.KpiID, cur.KpiID) || !sameID(m.ProjectID, cur.ProjectID)
		var undo *contextMove
		if in.UndoContextChange {
			if undo, err = ownLastMove(ctx, qq, p, cur, m.KpiID, m.ProjectID); err != nil {
				return err
			}
		}
		if !sameID(m.KpiID, cur.KpiID) {
			for _, k := range []*uuid.UUID{cur.KpiID, m.KpiID} {
				if k == nil {
					continue
				}
				if err := s.requireKpiAction(ctx, qq, p, authz.ActionTaskLinkKpi, *k, &cur.DivisionID); err != nil {
					return err
				}
			}
		}
		leavesOrJoinsKpiTotal := in.SetParent && !sameID(in.ParentTaskID, cur.ParentTaskID) && sameID(m.KpiID, cur.KpiID) && cur.KpiID != nil
		if leavesOrJoinsKpiTotal {
			if err := s.requireOpenKpiYear(ctx, qq, p, *cur.KpiID); err != nil {
				return err
			}
		}
		if m.ProjectID != nil && !sameID(m.ProjectID, cur.ProjectID) {
			if err := checkProject(ctx, qq, p, *m.ProjectID, cur.DivisionID); err != nil {
				return err
			}
		}
		newPICs, err := mergePICs(in.AssigneeID, in.SetAssignee, in.AssigneeIDs, in.SetAssignees, curPICs)
		if err != nil {
			return err
		}
		picsChanged := !samePeople(newPICs, curPICs)
		if picsChanged {
			added := make([]uuid.UUID, 0, len(newPICs))
			for _, u := range newPICs {
				if !slices.Contains(curPICs, u) {
					added = append(added, u)
				}
			}
			field := "assignee_ids"
			if !in.SetAssignees {
				field = "assignee_id"
			}
			if err := checkAssignees(ctx, qq, p.TenantID, cur.DivisionID, added, field); err != nil {
				return err
			}
			m.AssigneeID = primaryOf(newPICs)
		}
		newReviewers := curReviewers
		if in.SetReviewers {
			if err := requireSetReviewers(ctx, cur.DivisionID); err != nil {
				return err
			}
			if err := checkReviewers(ctx, qq, p, cur.DivisionID, in.ReviewerIDs, curReviewers, newPICs); err != nil {
				return err
			}
			newReviewers = in.ReviewerIDs
		} else if picsChanged && overrideOnlyPICs(curReviewers, newPICs) {
			return ruleErr(apperr.ErrValidation, CodeReviewerIsPIC, "assignee_ids", "Every reviewer of this task would be a PIC. Change the reviewers first.")
		}
		reviewersChanged := !samePeople(newReviewers, curReviewers)
		if err := applyReviewRequired(ctx, qq, p, cur, slices.Concat(curPICs, newPICs), in.ReviewRequired, &m); err != nil {
			return err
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
		if undo != nil {
			if err := undo.restoreColumn(ctx, qq, p.TenantID, id); err != nil {
				return err
			}
		}
		if err := setParent(ctx, tx, qq, p.TenantID, cur, in); err != nil {
			return err
		}
		parentAfter := cur.ParentTaskID
		if in.SetParent {
			parentAfter = in.ParentTaskID
		}
		if parentAfter == nil && contextChanged {
			if err := s.cascadeSubtaskContext(ctx, tx, qq, p, cur, m.KpiID, m.ProjectID, undo); err != nil {
				return err
			}
		}
		if picsChanged {
			if err := writeAssignees(ctx, qq, p.TenantID, id, newPICs); err != nil {
				return err
			}
			if err := StopRemovedAssigneeTimers(ctx, tx, qq, p.TenantID, id, newPICs); err != nil {
				return err
			}
		}
		if reviewersChanged {
			if err := writeReviewers(ctx, qq, p.TenantID, id, newReviewers); err != nil {
				return err
			}
		}
		if err := s.notifyPeople(ctx, tx, p, id, curPICs, newPICs, curReviewers, newReviewers); err != nil {
			return err
		}
		if err := collab.EmitStatusChanged(ctx, tx, s.Events, p.TenantID, id, &p.UserID, cur.Status, m.Status); err != nil {
			return err
		}
		if (reviewersChanged || picsChanged) && m.Status == StatusReview {
			if err := s.reroutePending(ctx, tx, qq, p.TenantID, cur, m.AssigneeID, curReviewers, newReviewers); err != nil {
				return err
			}
		}
		if t, err = s.loadDetail(ctx, qq, p.TenantID, id); err != nil {
			return err
		}
		after := taskFields(t)
		after["reviewer_ids"] = idStrs(newReviewers)
		if contextChanged {
			before[auditBoardColumn], after[auditBoardColumn] = idStr(cur.BoardColumnID), idStr(t.BoardColumnID)
		}
		return audit.Record(ctx, tx, audit.Event{Action: "task.update", EntityType: audit.EntityTask, EntityID: id,
			Before: before, After: after})
	})
	return t, err
}

func applyReviewRequired(ctx context.Context, qq *q.Queries, p authz.Principal, cur q.LockTaskRow,
	pics []uuid.UUID, want *bool, m *q.UpdateTaskParams) error {
	if want == nil || *want == cur.ReviewRequired {
		return nil
	}
	if *want {
		m.ReviewRequired, m.ReviewRequiredBy = true, &p.UserID
		return nil
	}
	res := authz.Resource{DivisionID: cur.DivisionID, IsCreator: cur.CreatedBy == p.UserID,
		IsAssignee: slices.Contains(pics, p.UserID)}
	if res.IsCreator {
		var err error
		if res.WasAssignee, err = qq.TaskCallerWasPicSinceReviewRequired(ctx, q.TaskCallerWasPicSinceReviewRequiredParams{
			TenantID: p.TenantID, TaskID: &cur.ID, UserID: p.UserID.String()}); err != nil {
			return err
		}
	}
	self := cur.ReviewRequiredBy != nil && *cur.ReviewRequiredBy == p.UserID
	if !authz.CanTurnOffReview(p, res, authz.TaskState{ReviewRequiredBySelf: self}) {
		return authz.Decision{Effect: authz.Deny}.Err()
	}
	m.ReviewRequired, m.ReviewRequiredBy = false, nil
	return nil
}

func (s *Service) Delete(ctx context.Context, id uuid.UUID, version int32, checkVersion bool) error {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, _, err := lockFor(ctx, qq, p, id, authz.ActionTaskDelete)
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
		if cur.KpiID != nil {
			if err := requireKpiTaskRemove(ctx, qq, p, cur, s.Today()); err != nil {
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
		if err := releaseSubtasks(ctx, tx, qq, p.TenantID, id); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Event{Action: "task.delete", EntityType: audit.EntityTask, EntityID: id,
			Before: lockedFields(cur), After: audit.Fields{"deleted": true, "version": cur.Version + 1}})
	})
}

func createStatus(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, in CreateInput) (string, error) {
	status := StatusTodo
	if in.Status != nil {
		status = *in.Status
	}
	if in.BoardColumnID != nil {
		if in.ProjectID == nil {
			return "", fieldNotFound("board_column_id")
		}
		col, err := qq.GetBoardColumn(ctx, q.GetBoardColumnParams{TenantID: tenantID, ID: *in.BoardColumnID})
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return "", fieldNotFound("board_column_id")
			}
			return "", err
		}
		if col.ProjectID != *in.ProjectID {
			return "", fieldNotFound("board_column_id")
		}
		if in.Status != nil && *in.Status != col.Category {
			return "", errColumnStatusMismatch
		}
		status = col.Category
	}
	return status, nil
}

func (s *Service) notifyPeople(ctx context.Context, tx pgx.Tx, p authz.Principal, taskID uuid.UUID, picsBefore, picsAfter, reviewersBefore, reviewersAfter []uuid.UUID) error {
	if err := collab.Emit(ctx, tx, s.Events, collab.Event{TenantID: p.TenantID, Kind: collab.EventPICsAdded, TaskID: taskID,
		ActorID: &p.UserID, UserIDs: collab.Added(picsBefore, picsAfter)}); err != nil {
		return err
	}
	return collab.Emit(ctx, tx, s.Events, collab.Event{TenantID: p.TenantID, Kind: collab.EventReviewersAdded, TaskID: taskID,
		ActorID: &p.UserID, UserIDs: collab.Added(reviewersBefore, reviewersAfter)})
}
