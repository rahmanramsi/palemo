// Package reviews implements the review gate (PLAN phase 3, Q4; J-S5, J-S6,
// J-V1, J-V2, J-M3): submit, routing (pure function RouteReview), decide
// with an eligibility re-check, the caller's queues and the task history.
// Every task reaches done only through an approved review; history is
// append-only (DB triggers).
package reviews

import (
	"context"
	"errors"
	"math"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/org"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/progress"
	"github.com/palemo/palemo/v2/api/internal/tasks"
)

// Problem codes (openapi.yaml submitTask/decideReview, Conflict and
// UnprocessableEntity responses). Task status codes are shared with tasks.
const (
	CodeNoEligibleReviewer   = "no_eligible_reviewer"
	CodeReviewNotesRequired  = "review_notes_required"
	CodeTaskUnassigned       = "task_unassigned"
	CodeReviewAlreadyDecided = "review_already_decided"
)

// Decisions (contract ReviewDecision) and review statuses.
const (
	DecisionApprove         = "approve"
	DecisionRequestRevision = "request_revision"
	DecisionReject          = "reject"

	StatusPending           = "pending"
	StatusApproved          = "approved"
	StatusRevisionRequested = "revision_requested"
	StatusRejected          = "rejected"
)

// HistoryLimit bounds TaskDetail.reviews (newest first).
const HistoryLimit = 100

var (
	errVersionMismatch = apperr.New(apperr.ErrPrecondition, httpx.CodeVersionMismatch,
		"The resource was changed by someone else. Reload and retry.")
	errStatusTransition = apperr.New(apperr.ErrConflict, tasks.CodeInvalidStatusTransition,
		"The task can be submitted only from todo, in_progress or revision.")
	errNotInReview = apperr.New(apperr.ErrConflict, tasks.CodeInvalidStatusTransition,
		"The task is not in review.")
	errProjectClosed = apperr.New(apperr.ErrConflict, tasks.CodeProjectClosed,
		"The project is completed or cancelled. Reopen it first.")
	errUnassigned = apperr.New(apperr.ErrValidation, CodeTaskUnassigned,
		"Assign the task before submitting it for review.")
	errNoReviewer = apperr.New(apperr.ErrValidation, CodeNoEligibleReviewer,
		"Nobody may review this task. Designate a reviewer or assign a division supervisor.")
	errAlreadyDecided = apperr.New(apperr.ErrConflict, CodeReviewAlreadyDecided,
		"This review was already decided.")
)

func errNotesRequired() error {
	e := apperr.New(apperr.ErrValidation, CodeReviewNotesRequired,
		"Notes are required to request a revision or reject.")
	e.Fields = []apperr.FieldError{{Field: "notes", Code: "required", Message: "Required for request_revision and reject."}}
	return e
}

// TxRunner runs fn in the caller's tenant transaction (handlers.Deps.InTx).
type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

// Service implements the review use cases. Tenant and actor come only from
// the session principal in ctx.
type Service struct {
	InTx TxRunner
	// Now is the request clock (waiting time); Today the tenant calendar day.
	Now   func() time.Time
	Today func() time.Time
}

// Review is one submission of a task. Task is set for queue/get reads
// (context fields only) and nil in a task's history.
type Review struct {
	ID            uuid.UUID
	TaskID        uuid.UUID
	DivisionID    uuid.UUID
	SubmissionNo  int32
	AssigneeID    uuid.UUID
	SubmittedBy   org.Person
	SubmittedAt   time.Time
	Pool          Pool
	Status        string
	SubmitNotes   *string
	DecisionNotes *string
	DecidedBy     *org.Person
	DecidedAt     *time.Time
	Reviewers     []org.Person // snapshot, PoolDesignated only
	Task          *tasks.Task
	// WaitingSeconds: now − submitted_at (pending) or decided_at − submitted_at.
	WaitingSeconds int32
	// KpiYearClosed: the task's KPI belongs to an objective of a past year
	// (tenant calendar) — approving is admin-only (approveYearOpen).
	KpiYearClosed bool
}

// kpiYearClosed mirrors approveYearOpen's year rule on a loaded row.
func (s *Service) kpiYearClosed(year pgtype.Int2, live pgtype.Bool) bool {
	return year.Valid && live.Valid && live.Bool && s.Today != nil && progress.IsPastYear(int(year.Int16), s.Today())
}

// ---- row mapping ------------------------------------------------------

func textPtr(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	s := t.String
	return &s
}

func tsPtr(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	u := t.Time.UTC()
	return &u
}

func datePtr(d pgtype.Date) *time.Time {
	if !d.Valid || d.InfinityModifier != pgtype.Finite {
		return nil
	}
	t := time.Date(d.Time.Year(), d.Time.Month(), d.Time.Day(), 0, 0, 0, 0, time.UTC)
	return &t
}

// coreRow is the common review column list (ListTaskReviews).
type coreRow = q.ListTaskReviewsRow

// ctxRow is the review + task context column list (GetReviewDetail and the
// queue queries share it).
type ctxRow = q.GetReviewDetailRow

func reviewFrom(r coreRow) Review {
	rv := Review{
		ID: r.ID, TaskID: r.TaskID, DivisionID: r.DivisionID, SubmissionNo: r.SubmissionNo, AssigneeID: r.AssigneeID,
		SubmittedBy: org.Person{ID: r.SubmittedBy, Name: r.SubmitterName}, SubmittedAt: r.SubmittedAt.Time.UTC(),
		Pool: Pool(r.ReviewerPool), Status: r.Status, SubmitNotes: textPtr(r.SubmitNotes),
		DecisionNotes: textPtr(r.Notes), DecidedAt: tsPtr(r.DecidedAt),
	}
	if r.DecidedBy != nil {
		rv.DecidedBy = &org.Person{ID: *r.DecidedBy, Name: r.DeciderName.String}
	}
	if rv.Pool == PoolDesignated {
		rv.Reviewers = make([]org.Person, 0, len(r.ReviewerIds))
		for i, id := range r.ReviewerIds {
			name := ""
			if i < len(r.ReviewerNames) {
				name = r.ReviewerNames[i]
			}
			rv.Reviewers = append(rv.Reviewers, org.Person{ID: id, Name: name})
		}
	}
	return rv
}

func clampSeconds(d time.Duration) int32 {
	s := int64(d / time.Second)
	return int32(max(0, min(s, math.MaxInt32))) //nolint:gosec // clamped
}

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

func (s *Service) detailFrom(r ctxRow) Review {
	rv := reviewFrom(coreRow{
		ID: r.ID, TaskID: r.TaskID, DivisionID: r.DivisionID, SubmissionNo: r.SubmissionNo, AssigneeID: r.AssigneeID,
		SubmittedBy: r.SubmittedBy, SubmittedAt: r.SubmittedAt, ReviewerPool: r.ReviewerPool, Status: r.Status,
		Notes: r.Notes, SubmitNotes: r.SubmitNotes, DecidedBy: r.DecidedBy, DecidedAt: r.DecidedAt,
		SubmitterName: r.SubmitterName, DeciderName: r.DeciderName, ReviewerIds: r.ReviewerIds, ReviewerNames: r.ReviewerNames,
	})
	rv.KpiYearClosed = s.kpiYearClosed(r.KpiObjectiveYear, r.KpiObjectiveLive)
	t := &tasks.Task{
		ID: r.TaskID, DivisionID: r.DivisionID, DivisionName: r.DivisionName, KpiID: r.KpiID, KpiName: textPtr(r.KpiName),
		ObjectiveID: r.ObjectiveID, ObjectiveName: textPtr(r.ObjectiveName), ProjectID: r.ProjectID,
		ProjectName: textPtr(r.ProjectName), ProjectStatus: textPtr(r.ProjectStatus), Title: r.TaskTitle, DueDate: datePtr(r.TaskDueDate), AssigneeID: r.TaskAssigneeID,
	}
	if r.TaskAssigneeID != nil && r.AssigneeName.Valid {
		t.Assignee = &org.Person{ID: *r.TaskAssigneeID, Name: r.AssigneeName.String, Role: r.AssigneeRole.String}
	}
	rv.Task = t
	end := s.now()
	if rv.DecidedAt != nil {
		end = *rv.DecidedAt
	}
	rv.WaitingSeconds = clampSeconds(end.Sub(rv.SubmittedAt))
	return rv
}

func notFoundIfNoRows(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return apperr.ErrNotFound
	}
	return err
}

// History returns the review history of a task the caller was already
// authorized to read (J-S6): newest first, at most HistoryLimit, one query.
// It does not re-check task visibility.
func (s *Service) History(ctx context.Context, taskID uuid.UUID) ([]Review, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return nil, err
	}
	var out []Review
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		out, err = s.history(ctx, q.New(tx), p.TenantID, taskID)
		return err
	})
	return out, err
}

func (s *Service) history(ctx context.Context, qq *q.Queries, tenantID, taskID uuid.UUID) ([]Review, error) {
	rows, err := qq.ListTaskReviews(ctx, q.ListTaskReviewsParams{TenantID: tenantID, TaskID: taskID})
	if err != nil {
		return nil, err
	}
	out := make([]Review, 0, len(rows))
	for _, r := range rows {
		rv := reviewFrom(r)
		rv.KpiYearClosed = s.kpiYearClosed(r.KpiObjectiveYear, r.KpiObjectiveLive)
		out = append(out, rv)
	}
	return out, nil
}

// ---- authorization facts ----------------------------------------------

// resourceOf builds the authz resource of a review for principal p.
// currentAssignee is the task's current assignee (may differ from the
// snapshot after a reassignment); both count as "own work".
func resourceOf(p authz.Principal, r Review, currentAssignee *uuid.UUID) authz.Resource {
	inSnapshot := false
	for _, rv := range r.Reviewers {
		if rv.ID == p.UserID {
			inSnapshot = true
			break
		}
	}
	return authz.Resource{
		DivisionID:  r.DivisionID,
		IsAssignee:  r.AssigneeID == p.UserID || (currentAssignee != nil && *currentAssignee == p.UserID),
		IsSubmitter: r.SubmittedBy.ID == p.UserID,
		IsDecider:   r.DecidedBy != nil && r.DecidedBy.ID == p.UserID,
		IsReviewer:  CurrentlyEligible(p, r.Pool, r.DivisionID, inSnapshot),
	}
}

// ReadResource is getReview's authz resource for a review loaded elsewhere
// (internal/refnames): r needs DivisionID, AssigneeID, SubmittedBy.ID,
// DecidedBy, Pool and Reviewers (the snapshot as getReview loads it).
func ReadResource(p authz.Principal, r Review, currentAssignee *uuid.UUID) authz.Resource {
	return resourceOf(p, r, currentAssignee)
}

// Get returns one review with task context (getReview). Readable by the
// submitter, the assignee, currently eligible reviewers, the decider and
// division readers; otherwise 404.
func (s *Service) Get(ctx context.Context, id uuid.UUID) (Review, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Review{}, err
	}
	var out Review
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		r, err := q.New(tx).GetReviewDetail(ctx, q.GetReviewDetailParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		out = s.detailFrom(r)
		return authz.Require(ctx, authz.ActionReviewRead, resourceOf(p, out, r.TaskAssigneeID))
	})
	return out, err
}

// ---- submit -------------------------------------------------------------

// taskAudit are the audited task fields changed by the review gate.
func taskAudit(status string, version int32, completed bool) audit.Fields {
	return audit.Fields{"status": status, "version": version, "completed": completed}
}

func projectOpen(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, projectID *uuid.UUID) error {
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

// SubmitResult is the task after submission with its review history.
type SubmitResult struct {
	Task    tasks.Task
	History []Review
}

// Submit moves a task to review and appends a pending review routed per Q4
// (idempotent, audited). version is the optional If-Match (checked when
// checkVersion). notes is the optional note for the reviewer.
func (s *Service) Submit(ctx context.Context, taskID uuid.UUID, version int32, checkVersion bool, notes *string) (SubmitResult, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return SubmitResult{}, err
	}
	var out SubmitResult
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		t, err := qq.ReviewLockTask(ctx, q.ReviewLockTaskParams{TenantID: p.TenantID, ID: taskID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionTaskSubmit, authz.Resource{DivisionID: t.DivisionID,
			IsCreator: t.CreatedBy == p.UserID, IsAssignee: t.AssigneeID != nil && *t.AssigneeID == p.UserID}); err != nil {
			return err
		}
		if checkVersion && t.Version != version {
			return errVersionMismatch
		}
		switch t.Status {
		case tasks.StatusTodo, tasks.StatusInProgress, tasks.StatusRevision:
		default:
			return errStatusTransition
		}
		if t.AssigneeID == nil {
			return errUnassigned
		}
		if err := projectOpen(ctx, qq, p.TenantID, t.ProjectID); err != nil {
			return err
		}
		route, err := s.route(ctx, qq, p, t)
		if err != nil {
			return err
		}
		no, err := qq.ReviewNextSubmissionNo(ctx, q.ReviewNextSubmissionNoParams{TenantID: p.TenantID, TaskID: taskID})
		if err != nil {
			return err
		}
		var sn pgtype.Text
		if notes != nil {
			sn = pgtype.Text{String: *notes, Valid: true}
		}
		reviewID, err := qq.InsertReview(ctx, q.InsertReviewParams{TenantID: p.TenantID, TaskID: taskID, DivisionID: t.DivisionID,
			SubmissionNo: no, AssigneeID: *t.AssigneeID, SubmittedBy: p.UserID, ReviewerPool: string(route.Pool), SubmitNotes: sn})
		if err != nil {
			return err
		}
		if route.Pool == PoolDesignated {
			if err := qq.InsertReviewReviewers(ctx, q.InsertReviewReviewersParams{TenantID: p.TenantID, ReviewID: reviewID,
				UserIds: route.Reviewers}); err != nil {
				return err
			}
		}
		nv, err := qq.ReviewSetTaskStatus(ctx, q.ReviewSetTaskStatusParams{TenantID: p.TenantID, ID: taskID,
			Version: t.Version, Status: tasks.StatusReview})
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return errVersionMismatch
			}
			return err
		}
		if err := audit.Record(ctx, tx, audit.Event{Action: "task.submit", EntityType: audit.EntityTask, EntityID: taskID,
			Before: taskAudit(t.Status, t.Version, t.CompletedAt.Valid), After: taskAudit(tasks.StatusReview, nv, false)}); err != nil {
			return err
		}
		after := audit.Fields{"task_id": taskID.String(), "submission_no": no, "status": StatusPending,
			"reviewer_pool": string(route.Pool), "assignee_id": t.AssigneeID.String(), "submit_notes_length": noteLen(notes)}
		if route.Pool == PoolDesignated {
			after["reviewer_count"] = len(route.Reviewers)
		}
		if err := audit.Record(ctx, tx, audit.Event{Action: "review.submit", EntityType: audit.EntityReview, EntityID: reviewID, After: after}); err != nil {
			return err
		}
		// Response: the task detail and history, read in the same transaction.
		ts := &tasks.Service{InTx: func(ctx context.Context, fn func(tx pgx.Tx) error) error { return fn(tx) }, Today: s.Today}
		if out.Task, err = ts.Get(ctx, taskID); err != nil {
			return err
		}
		out.History, err = s.history(ctx, qq, p.TenantID, taskID)
		return err
	})
	return out, err
}

func noteLen(s *string) int {
	if s == nil {
		return 0
	}
	return len([]rune(*s))
}

// route loads the routing facts (bounded, index-backed) and applies RouteReview.
func (s *Service) route(ctx context.Context, qq *q.Queries, p authz.Principal, t q.ReviewLockTaskRow) (Route, error) {
	in := RoutingInput{AssigneeID: *t.AssigneeID, SubmitterID: p.UserID, AssigneeRole: authz.Role(t.AssigneeRole.String)}
	var err error
	if t.KpiID != nil || t.ProjectID != nil {
		if in.Designated, err = qq.ReviewDesignatedReviewers(ctx, q.ReviewDesignatedReviewersParams{
			TenantID: p.TenantID, KpiID: t.KpiID, ProjectID: t.ProjectID}); err != nil {
			return Route{}, err
		}
	}
	if in.DivisionSupervisors, err = qq.ReviewDivisionSupervisors(ctx, q.ReviewDivisionSupervisorsParams{
		TenantID: p.TenantID, DivisionID: t.DivisionID}); err != nil {
		return Route{}, err
	}
	if in.Managers, err = qq.ReviewUsersWithRole(ctx, q.ReviewUsersWithRoleParams{TenantID: p.TenantID, Role: string(authz.RoleManager)}); err != nil {
		return Route{}, err
	}
	if in.Admins, err = qq.ReviewUsersWithRole(ctx, q.ReviewUsersWithRoleParams{TenantID: p.TenantID, Role: string(authz.RoleAdmin)}); err != nil {
		return Route{}, err
	}
	r, ok := RouteReview(in)
	if !ok {
		return Route{}, errNoReviewer
	}
	return r, nil
}

// ---- decide -------------------------------------------------------------

// approveYearOpen refuses approving a task under a KPI whose objective
// belongs to a past year (tenant calendar, progress.IsPastYear) unless the
// decider is admin (403 objective_year_closed, same rule as the past-year
// objective/KPI writes). Evaluated at decision time; request_revision and
// reject are not affected (they do not complete work on the closed year).
func (s *Service) approveYearOpen(ctx context.Context, qq *q.Queries, p authz.Principal, kpiID *uuid.UUID) error {
	if kpiID == nil || p.Role == authz.RoleAdmin {
		return nil
	}
	year, err := qq.ReviewKpiObjectiveYear(ctx, q.ReviewKpiObjectiveYearParams{TenantID: p.TenantID, KpiID: *kpiID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if progress.IsPastYear(int(year), s.Today()) {
		return authz.Decision{Effect: authz.Deny, Code: authz.CodeObjectiveYearClosed}.Err()
	}
	return nil
}

// Decide approves, requests a revision or rejects a pending review
// (idempotent, audited). Eligibility is re-checked now (G4); the first
// decision wins (row lock).
func (s *Service) Decide(ctx context.Context, reviewID uuid.UUID, decision string, notes *string) (Review, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Review{}, err
	}
	var newStatus, taskStatus string
	switch decision {
	case DecisionApprove:
		newStatus, taskStatus = StatusApproved, tasks.StatusDone
	case DecisionRequestRevision:
		newStatus, taskStatus = StatusRevisionRequested, tasks.StatusRevision
	case DecisionReject:
		newStatus, taskStatus = StatusRejected, tasks.StatusRejected
	default:
		return Review{}, errors.New("reviews: unknown decision")
	}
	var out Review
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		r, err := qq.GetReviewDetail(ctx, q.GetReviewDetailParams{TenantID: p.TenantID, ID: reviewID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		rv := s.detailFrom(r)
		// Lock order: task, then review.
		t, err := qq.ReviewLockTask(ctx, q.ReviewLockTaskParams{TenantID: p.TenantID, ID: rv.TaskID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionReviewDecide, resourceOf(p, rv, t.AssigneeID)); err != nil {
			return err
		}
		st, err := qq.LockReview(ctx, q.LockReviewParams{TenantID: p.TenantID, ID: reviewID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if st != StatusPending {
			return errAlreadyDecided
		}
		if decision != DecisionApprove && (notes == nil || strings.TrimSpace(*notes) == "") {
			return errNotesRequired()
		}
		if t.Status != tasks.StatusReview {
			return errNotInReview
		}
		if err := projectOpen(ctx, qq, p.TenantID, t.ProjectID); err != nil {
			return err
		}
		if decision == DecisionApprove {
			if err := s.approveYearOpen(ctx, qq, p, t.KpiID); err != nil {
				return err
			}
		}
		var dn pgtype.Text
		if notes != nil && strings.TrimSpace(*notes) != "" {
			dn = pgtype.Text{String: *notes, Valid: true}
		}
		if _, err := qq.DecideReview(ctx, q.DecideReviewParams{TenantID: p.TenantID, ID: reviewID, Status: newStatus,
			Notes: dn, DecidedBy: &p.UserID}); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return errAlreadyDecided
			}
			return err
		}
		nv, err := qq.ReviewSetTaskStatus(ctx, q.ReviewSetTaskStatusParams{TenantID: p.TenantID, ID: rv.TaskID,
			Version: t.Version, Status: taskStatus})
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return errVersionMismatch
			}
			return err
		}
		if err := audit.Record(ctx, tx, audit.Event{Action: "review.decide", EntityType: audit.EntityReview, EntityID: reviewID,
			Before: audit.Fields{"status": StatusPending, "decided_by": nil},
			After: audit.Fields{"status": newStatus, "decided_by": p.UserID.String(), "decision": decision,
				"task_id": rv.TaskID.String(), "notes_length": noteLen(notes)}}); err != nil {
			return err
		}
		if err := audit.Record(ctx, tx, audit.Event{Action: "task.review_decision", EntityType: audit.EntityTask, EntityID: rv.TaskID,
			Before: taskAudit(t.Status, t.Version, t.CompletedAt.Valid),
			After:  taskAudit(taskStatus, nv, taskStatus == tasks.StatusDone)}); err != nil {
			return err
		}
		// A done/rejected task can no longer be tracked: end its running timer.
		if taskStatus == tasks.StatusDone || taskStatus == tasks.StatusRejected {
			if err := tasks.StopTaskTimers(ctx, tx, qq, p.TenantID, rv.TaskID, "task_"+taskStatus); err != nil {
				return err
			}
		}
		d, err := qq.GetReviewDetail(ctx, q.GetReviewDetailParams{TenantID: p.TenantID, ID: reviewID})
		if err != nil {
			return err
		}
		out = s.detailFrom(d)
		return nil
	})
	return out, err
}
