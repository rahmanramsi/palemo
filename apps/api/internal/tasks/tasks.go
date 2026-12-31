package tasks

import (
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/collab"
	"github.com/palemo/palemo/api/internal/org"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/progress"
	"github.com/palemo/palemo/api/internal/tasknum"
)

const (
	CodeTaskParentConflict      = "task_parent_conflict"
	CodeParentDivisionMismatch  = "parent_division_mismatch"
	CodeAssigneeNotInDivision   = "assignee_not_in_division"
	CodeInvalidStatusTransition = "invalid_status_transition"
	CodeDateRangeInvalid        = "date_range_invalid"
	CodeTaskInReview            = "task_in_review"
	CodeTaskClosed              = "task_closed"
	CodeProjectClosed           = "project_closed"
	CodeBoardNeighborInvalid    = "board_neighbor_invalid"
)

const (
	MaxTaskPosition = 1000000
)

const (
	StatusBacklog    = "backlog"
	StatusTodo       = "todo"
	StatusInProgress = "in_progress"
	StatusReview     = "review"
	StatusBlocked    = "blocked"
	StatusDone       = "done"
	StatusRejected   = "rejected"
)

type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

type Service struct {
	InTx         TxRunner
	Today        func() time.Time
	Now          func() time.Time
	Events       collab.Enqueuer
	OpenReview   func(ctx context.Context, tx pgx.Tx, taskID uuid.UUID) error
	SubmitReview func(ctx context.Context, tx pgx.Tx, taskID uuid.UUID) error
}

type Task struct {
	ID                 uuid.UUID
	Number             int64
	Key                string
	DivisionID         uuid.UUID
	DivisionName       string
	KpiID              *uuid.UUID
	KpiName            *string
	ObjectiveID        *uuid.UUID
	ObjectiveName      *string
	ProjectID          *uuid.UUID
	ProjectName        *string
	ProjectStatus      *string
	Title              string
	Description        *string
	Status             string
	Priority           string
	AssigneeID         *uuid.UUID
	Assignee           *org.Person
	AssigneeRoles      Roles
	StartDate          *time.Time
	DueDate            *time.Time
	Position           int32
	AttachmentCount    int32
	CompletedAt        *time.Time
	Version            int32
	CreatedBy          uuid.UUID
	CreatedByName      *string
	CreatedAt          time.Time
	UpdatedAt          time.Time
	Kpi                *KpiRule
	Assignees          []Assignee
	Reviewers          []org.Person
	ReviewerSource     string
	ReviewRequired     bool
	RevisionRequested  bool
	AwaitingApproval   bool
	ReviewRequiredBy   *uuid.UUID
	CallerWasPIC       bool
	BoardRank          string
	CallerInProject    bool
	BoardColumnID      *uuid.UUID
	ArchivedAt         *time.Time
	Labels             []Label
	Recurrence         *Recurrence
	ParentTaskID       *uuid.UUID
	SubtaskDone        int32
	SubtaskTotal       int32
	HasSubtasks        bool
	Parent             *ParentRef
	Subtasks           []Task
	SubtasksNextCursor *string
}

func (t Task) TeamMember(p authz.Principal) bool {
	if t.ProjectID != nil {
		return t.CallerInProject
	}
	return p.MemberOf(t.DivisionID)
}

type ParentRef struct {
	ID    uuid.UUID
	Key   string
	Title string
}

type Roles struct {
	Tenant   string
	Division string
}

func person(id uuid.UUID, name string, tenantRole pgtype.Text) org.Person {
	return org.Person{ID: id, Name: name, TenantRole: tenantRole.String}
}

type KpiRule struct {
	DivisionID uuid.UUID
	PicID      *uuid.UUID
	PicIDs     []uuid.UUID
	PastYear   bool
}

type taskRow = q.GetTaskRow

func (s *Service) taskFrom(r taskRow) Task {
	t := Task{
		ID: r.ID, Number: r.Number, Key: tasknum.Key(r.TaskPrefix, r.Number), DivisionID: r.DivisionID, DivisionName: r.DivisionName,
		KpiID: r.KpiID, KpiName: textPtr(r.KpiName), ObjectiveID: r.ObjectiveID, ObjectiveName: textPtr(r.ObjectiveName),
		ProjectID: r.ProjectID, ProjectName: textPtr(r.ProjectName), ProjectStatus: textPtr(r.ProjectStatus),
		Title: r.Title, Description: textPtr(r.Description), Status: r.Status, Priority: r.Priority,
		AssigneeID: r.AssigneeID, StartDate: datePtr(r.StartDate), DueDate: datePtr(r.DueDate),
		Position: r.Position, AttachmentCount: r.AttachmentCount,
		CompletedAt: tsPtr(r.CompletedAt), Version: r.Version, CreatedBy: r.CreatedBy,
		CreatedAt: r.CreatedAt.Time.UTC(), UpdatedAt: r.UpdatedAt.Time.UTC(),
		ReviewRequired: r.ReviewRequired, RevisionRequested: r.RevisionRequestedAt.Valid, AwaitingApproval: r.AwaitingApproval, BoardRank: r.BoardRank,
		BoardColumnID: r.BoardColumnID, ArchivedAt: tsPtr(r.ArchivedAt),
		ParentTaskID: r.ParentTaskID,
	}
	if r.AssigneeID != nil && r.AssigneeName.Valid {
		pp := person(*r.AssigneeID, r.AssigneeName.String, r.AssigneeTenantRole)
		t.Assignee = &pp
		t.AssigneeRoles = Roles{Tenant: r.AssigneeTenantRole.String, Division: r.AssigneeDivisionRole.String}
	}
	if r.KpiLive && r.KpiDivisionID != nil && r.KpiYear.Valid {
		t.Kpi = &KpiRule{DivisionID: *r.KpiDivisionID, PicID: r.KpiPicID, PicIDs: r.KpiPicIds,
			PastYear: progress.IsPastYear(int(r.KpiYear.Int16), s.Today())}
	}
	return t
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

func (s *Service) loadDetail(ctx context.Context, qq *q.Queries, tenantID, id uuid.UUID) (Task, error) {
	r, err := qq.GetTask(ctx, q.GetTaskParams{TenantID: tenantID, ID: id})
	if err != nil {
		return Task{}, notFoundIfNoRows(err)
	}
	t := s.taskFrom(r)
	one := []Task{t}
	if err := s.attachAssignees(ctx, qq, tenantID, one); err != nil {
		return Task{}, err
	}
	t = one[0]
	if err := s.loadReviewers(ctx, qq, tenantID, &t); err != nil {
		return Task{}, err
	}
	if t.ReviewRequiredBy, err = qq.TaskReviewRequiredBy(ctx, q.TaskReviewRequiredByParams{TenantID: tenantID, ID: id}); err != nil {
		return Task{}, err
	}
	if p, ok := authz.PrincipalFrom(ctx); ok && t.ReviewRequired && t.CreatedBy == p.UserID {
		if t.CallerWasPIC, err = qq.TaskCallerWasPicSinceReviewRequired(ctx, q.TaskCallerWasPicSinceReviewRequiredParams{
			TenantID: tenantID, TaskID: &id, UserID: p.UserID.String()}); err != nil {
			return Task{}, err
		}
	}
	creators, err := qq.UserNamesByIDs(ctx, q.UserNamesByIDsParams{TenantID: tenantID, Ids: []uuid.UUID{t.CreatedBy}})
	if err != nil {
		return Task{}, err
	}
	if len(creators) == 1 {
		t.CreatedByName = &creators[0].DisplayName
	}
	if t.Recurrence, err = taskRecurrence(ctx, qq, tenantID, id); err != nil {
		return Task{}, err
	}
	if err := s.loadSubtasks(ctx, qq, tenantID, &t); err != nil {
		return Task{}, err
	}
	if err := s.loadParentRef(ctx, qq, tenantID, &t); err != nil {
		return Task{}, err
	}
	return t, nil
}
