package tasks

import (
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/knowledgelinks"
	"github.com/palemo/palemo/v2/api/internal/org"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

// Problem codes (documented in openapi.yaml: Conflict/UnprocessableEntity
// responses and the TaskCreate/TaskUpdate/ChecklistItemCreate/deleteTask
// descriptions).
const (
	CodeTaskParentConflict      = "task_parent_conflict"
	CodeParentDivisionMismatch  = "parent_division_mismatch"
	CodeAssigneeNotInDivision   = "assignee_not_in_division"
	CodeChecklistLimitReached   = "checklist_limit_reached"
	CodeInvalidStatusTransition = "invalid_status_transition"
	CodeDateRangeInvalid        = "date_range_invalid"
	CodeTaskInReview            = "task_in_review"
	CodeTaskClosed              = "task_closed"
	CodeProjectClosed           = "project_closed"
)

// Bounds (openapi.yaml).
const (
	MaxChecklistItems = 200 // per task (ChecklistItemCreate, TaskCreate.checklist)
	MaxTaskPosition   = 1000000
	MaxItemPosition   = 1000
)

// Task statuses (EXECUTION.md: todo|in_progress|review|revision|done|rejected).
const (
	StatusTodo       = "todo"
	StatusInProgress = "in_progress"
	StatusReview     = "review"
	StatusRevision   = "revision"
	StatusDone       = "done"
	StatusRejected   = "rejected"
)

// TxRunner runs fn in the caller's tenant transaction (handlers.Deps.InTx).
type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

// Service implements the task and checklist use cases. Tenant and actor
// come only from the session principal in ctx.
type Service struct {
	InTx TxRunner
	// Today returns the calendar date in the organization time zone
	// (handlers.Deps.Today); used for due filters and the past-year rule.
	Today func() time.Time
}

// Task is a task with its display context. Checklist is nil for list items.
type Task struct {
	ID            uuid.UUID
	DivisionID    uuid.UUID
	DivisionName  string
	KpiID         *uuid.UUID
	KpiName       *string
	ObjectiveID   *uuid.UUID
	ObjectiveName *string
	ProjectID     *uuid.UUID
	ProjectName   *string
	// ProjectStatus is the parent project's status (nil without a project);
	// read with the task (same JOIN) for the permission flags.
	ProjectStatus  *string
	Title          string
	Description    *string
	Status         string
	Priority       string
	AssigneeID     *uuid.UUID
	Assignee       *org.Person
	StartDate      *time.Time
	DueDate        *time.Time
	Position       int32
	ChecklistTotal int32
	ChecklistDone  int32
	CompletedAt    *time.Time
	Version        int32
	CreatedBy      uuid.UUID
	CreatedAt      time.Time
	UpdatedAt      time.Time
	Checklist      []ChecklistItem
	// Kpi is the parent KPI rule deleteTask enforces (requireKpiTaskRemove);
	// nil without a live KPI. Read with the task (same JOIN) for can_delete.
	Kpi *KpiRule
	// RelatedKnowledge is TaskDetail.related_knowledge (detail reads only;
	// nil in lists): direct links plus the KPI's and project's, readable by
	// the caller, in one query (knowledgelinks.RelatedForTask).
	RelatedKnowledge []knowledgelinks.Related
}

// KpiRule is the Resource of the ActionKpiUpdateActual check on a task's KPI.
type KpiRule struct {
	DivisionID uuid.UUID
	PicID      *uuid.UUID
	PastYear   bool
}

// ChecklistItem is one checklist entry of a task.
type ChecklistItem struct {
	ID        uuid.UUID
	TaskID    uuid.UUID
	Title     string
	Done      bool
	Position  int32
	DoneAt    *time.Time
	DoneBy    *uuid.UUID
	Version   int32
	CreatedAt time.Time
	UpdatedAt time.Time
}

// taskRow is the common shape of every task read (same column list).
type taskRow = q.GetTaskRow

// taskFrom maps a task row; the KPI past-year rule uses s.Today().
func (s *Service) taskFrom(r taskRow) Task {
	t := Task{
		ID: r.ID, DivisionID: r.DivisionID, DivisionName: r.DivisionName,
		KpiID: r.KpiID, KpiName: textPtr(r.KpiName), ObjectiveID: r.ObjectiveID, ObjectiveName: textPtr(r.ObjectiveName),
		ProjectID: r.ProjectID, ProjectName: textPtr(r.ProjectName), ProjectStatus: textPtr(r.ProjectStatus),
		Title: r.Title, Description: textPtr(r.Description), Status: r.Status, Priority: r.Priority,
		AssigneeID: r.AssigneeID, StartDate: datePtr(r.StartDate), DueDate: datePtr(r.DueDate),
		Position: r.Position, ChecklistTotal: r.ChecklistTotal, ChecklistDone: r.ChecklistDone,
		CompletedAt: tsPtr(r.CompletedAt), Version: r.Version, CreatedBy: r.CreatedBy,
		CreatedAt: r.CreatedAt.Time.UTC(), UpdatedAt: r.UpdatedAt.Time.UTC(),
	}
	if r.AssigneeID != nil && r.AssigneeName.Valid {
		t.Assignee = &org.Person{ID: *r.AssigneeID, Name: r.AssigneeName.String, Role: r.AssigneeRole.String}
	}
	if r.KpiLive && r.KpiDivisionID != nil && r.KpiYear.Valid {
		t.Kpi = &KpiRule{DivisionID: *r.KpiDivisionID, PicID: r.KpiPicID,
			PastYear: progress.IsPastYear(int(r.KpiYear.Int16), s.Today())}
	}
	return t
}

func itemFrom(r q.ListTaskChecklistRow) ChecklistItem {
	return ChecklistItem{
		ID: r.ID, TaskID: r.TaskID, Title: r.Title, Done: r.IsDone, Position: r.Position,
		DoneAt: tsPtr(r.DoneAt), DoneBy: r.DoneBy, Version: r.Version,
		CreatedAt: r.CreatedAt.Time.UTC(), UpdatedAt: r.UpdatedAt.Time.UTC(),
	}
}

func convRows[A, B any](in []A, f func(A) B) []B {
	out := make([]B, 0, len(in))
	for _, a := range in {
		out = append(out, f(a))
	}
	return out
}

func notFoundIfNoRows(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return apperr.ErrNotFound
	}
	return err
}

func textPtr(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	s := t.String
	return &s
}

func ptrText(s *string) pgtype.Text {
	if s == nil {
		return pgtype.Text{}
	}
	return pgtype.Text{String: *s, Valid: true}
}

func datePtr(d pgtype.Date) *time.Time {
	if !d.Valid || d.InfinityModifier != pgtype.Finite {
		return nil
	}
	t := time.Date(d.Time.Year(), d.Time.Month(), d.Time.Day(), 0, 0, 0, 0, time.UTC)
	return &t
}

func ptrDate(t *time.Time) pgtype.Date {
	if t == nil {
		return pgtype.Date{}
	}
	return pgtype.Date{Time: *t, Valid: true}
}

func tsPtr(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	u := t.Time.UTC()
	return &u
}

func idStr(id *uuid.UUID) any {
	if id == nil {
		return nil
	}
	return id.String()
}

func dateStr(t *time.Time) any {
	if t == nil {
		return nil
	}
	return t.Format(time.DateOnly)
}

// loadDetail reads a task with its checklist (bounded) in tx.
func (s *Service) loadDetail(ctx context.Context, qq *q.Queries, tenantID, id uuid.UUID) (Task, error) {
	r, err := qq.GetTask(ctx, q.GetTaskParams{TenantID: tenantID, ID: id})
	if err != nil {
		return Task{}, notFoundIfNoRows(err)
	}
	t := s.taskFrom(r)
	items, err := qq.ListTaskChecklist(ctx, q.ListTaskChecklistParams{TenantID: tenantID, TaskID: id})
	if err != nil {
		return Task{}, err
	}
	t.Checklist = convRows(items, itemFrom)
	t.RelatedKnowledge = []knowledgelinks.Related{}
	if p, ok := authz.PrincipalFrom(ctx); ok {
		if t.RelatedKnowledge, err = knowledgelinks.RelatedForTask(ctx, qq, p, id, t.KpiID, t.ProjectID); err != nil {
			return Task{}, err
		}
	}
	return t, nil
}
