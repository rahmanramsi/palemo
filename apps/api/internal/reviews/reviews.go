package reviews

import (
	"context"
	"errors"
	"math"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/audit"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/collab"
	"github.com/palemo/palemo/api/internal/org"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/httpx"
	"github.com/palemo/palemo/api/internal/progress"
	"github.com/palemo/palemo/api/internal/reviewroute"
	"github.com/palemo/palemo/api/internal/tasknum"
	"github.com/palemo/palemo/api/internal/tasks"
)

const (
	CodeNoEligibleReviewer   = "no_eligible_reviewer"
	CodeReviewNotesRequired  = "review_notes_required"
	CodeReviewAlreadyDecided = "review_already_decided"
)

const (
	DecisionApprove         = "approve"
	DecisionRequestRevision = "request_revision"
	DecisionReject          = "reject"

	StatusPending           = "pending"
	StatusApproved          = "approved"
	StatusRevisionRequested = "revision_requested"
	StatusRejected          = "rejected"
	StatusWithdrawn         = "withdrawn"
)

const HistoryLimit = 100

var (
	errVersionMismatch = apperr.New(apperr.ErrPrecondition, httpx.CodeVersionMismatch,
		"The resource was changed by someone else. Reload and retry.")
	errStatusTransition = apperr.New(apperr.ErrConflict, tasks.CodeInvalidStatusTransition,
		"The task is already in review.")
	errPendingExists = apperr.New(apperr.ErrConflict, tasks.CodeInvalidStatusTransition,
		"A review of this task is already pending.")
	errNotInReview = apperr.New(apperr.ErrConflict, tasks.CodeInvalidStatusTransition,
		"The task is not in review.")
	errProjectClosed = apperr.New(apperr.ErrConflict, tasks.CodeProjectClosed,
		"The project is completed or cancelled. Reopen it first.")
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

type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

type Service struct {
	InTx   TxRunner
	Now    func() time.Time
	Today  func() time.Time
	Events collab.Enqueuer
}

type Review struct {
	ID                 uuid.UUID
	TaskID             uuid.UUID
	DivisionID         uuid.UUID
	SubmissionNo       int32
	AssigneeID         uuid.UUID
	SubmittedBy        org.Person
	SubmittedAt        time.Time
	Pool               Pool
	Status             string
	SubmitNotes        *string
	DecisionNotes      *string
	DecidedBy          *org.Person
	DecidedAt          *time.Time
	Reviewers          []org.Person
	Task               *tasks.Task
	WaitingSeconds     int32
	KpiYearClosed      bool
	TaskPICs           []uuid.UUID
	TaskReviewers      []uuid.UUID
	TaskHasDescription bool
	Unread             bool
}

func (s *Service) kpiYearClosed(year pgtype.Int2, live pgtype.Bool) bool {
	return year.Valid && live.Valid && live.Bool && s.Today != nil && progress.IsPastYear(int(year.Int16), s.Today())
}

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

type coreRow = q.ListTaskReviewsRow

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
	if rv.Pool == PoolDesignated || rv.Pool == PoolTask {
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
	return int32(max(0, min(s, math.MaxInt32))) //nolint:gosec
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
	rv.TaskPICs, rv.TaskReviewers = r.TaskPicIds, r.TaskReviewerIds
	rv.TaskHasDescription = r.TaskHasDescription
	t := &tasks.Task{
		ID: r.TaskID, Number: r.TaskNumber, Key: tasknum.Key(r.TaskPrefix, r.TaskNumber), Priority: r.TaskPriority, DivisionID: r.DivisionID, DivisionName: r.DivisionName, KpiID: r.KpiID, KpiName: textPtr(r.KpiName),
		ObjectiveID: r.ObjectiveID, ObjectiveName: textPtr(r.ObjectiveName), ProjectID: r.ProjectID,
		ProjectName: textPtr(r.ProjectName), ProjectStatus: textPtr(r.ProjectStatus), Title: r.TaskTitle, DueDate: datePtr(r.TaskDueDate), AssigneeID: r.TaskAssigneeID,
	}
	if r.TaskAssigneeID != nil && r.AssigneeName.Valid {
		t.Assignee = &org.Person{ID: *r.TaskAssigneeID, Name: r.AssigneeName.String, TenantRole: r.AssigneeTenantRole.String}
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
	pics, err := qq.TaskAssigneeIDs(ctx, q.TaskAssigneeIDsParams{TenantID: tenantID, ID: taskID})
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	trs, err := qq.TaskReviewerIDs(ctx, q.TaskReviewerIDsParams{TenantID: tenantID, TaskID: taskID})
	if err != nil {
		return nil, err
	}
	out := make([]Review, 0, len(rows))
	for _, r := range rows {
		rv := reviewFrom(r)
		rv.KpiYearClosed = s.kpiYearClosed(r.KpiObjectiveYear, r.KpiObjectiveLive)
		rv.TaskPICs, rv.TaskReviewers = pics, trs
		out = append(out, rv)
	}
	return out, nil
}

func resourceOf(p authz.Principal, r Review, currentAssignee *uuid.UUID) authz.Resource {
	inSnapshot := false
	for _, rv := range r.Reviewers {
		if rv.ID == p.UserID {
			inSnapshot = true
			break
		}
	}
	return authz.Resource{
		DivisionID: r.DivisionID,
		IsAssignee: r.AssigneeID == p.UserID || (currentAssignee != nil && *currentAssignee == p.UserID) ||
			slices.Contains(r.TaskPICs, p.UserID),
		IsSubmitter: r.SubmittedBy.ID == p.UserID,
		IsDecider:   r.DecidedBy != nil && r.DecidedBy.ID == p.UserID,
		IsReviewer:  CurrentlyEligible(p, r.Pool, r.DivisionID, inSnapshot, r.TaskReviewers, r.TaskPICs),
	}
}

func ReadResource(p authz.Principal, r Review, currentAssignee *uuid.UUID) authz.Resource {
	return resourceOf(p, r, currentAssignee)
}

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
		if err := authz.Require(ctx, authz.ActionReviewRead, resourceOf(p, out, r.TaskAssigneeID)); err != nil {
			return err
		}
		return attachTaskAssignees(ctx, q.New(tx), p.TenantID, []Review{out})
	})
	return out, err
}

func attachTaskAssignees(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, rs []Review) error {
	ids := make([]uuid.UUID, 0, len(rs))
	for _, r := range rs {
		if r.Task != nil {
			ids = append(ids, r.Task.ID)
		}
	}
	by, err := tasks.AssigneesFor(ctx, qq, tenantID, ids)
	if err != nil {
		return err
	}
	for _, r := range rs {
		if r.Task != nil {
			r.Task.Assignees = by[r.Task.ID]
			if r.Task.Assignees == nil {
				r.Task.Assignees = []tasks.Assignee{}
			}
		}
	}
	return nil
}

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

type SubmitResult struct {
	Task    tasks.Task
	History []Review
}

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
		if err := requireTaskAction(ctx, qq, p, authz.ActionTaskSubmit, t.ID, t.DivisionID, t.CreatedBy, t.ProjectID, t.Status); err != nil {
			return err
		}
		if checkVersion && t.Version != version {
			return errVersionMismatch
		}
		switch t.Status {
		case tasks.StatusBacklog, tasks.StatusTodo, tasks.StatusInProgress, tasks.StatusBlocked, tasks.StatusDone, tasks.StatusRejected:
		default:
			return errStatusTransition
		}
		if err := projectOpen(ctx, qq, p.TenantID, t.ProjectID); err != nil {
			return err
		}
		if authz.TaskStatusClosed(t.Status) {
			if err := s.approveYearOpen(ctx, qq, p, t.KpiID); err != nil {
				return err
			}
		}
		if _, err := qq.PendingReviewForTask(ctx, q.PendingReviewForTaskParams{TenantID: p.TenantID, TaskID: t.ID}); err == nil {
			return errPendingExists
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		if _, err := s.submitLocked(ctx, tx, qq, p, t, notes); err != nil {
			return err
		}
		ts := &tasks.Service{InTx: func(ctx context.Context, fn func(tx pgx.Tx) error) error { return fn(tx) }, Today: s.Today}
		if out.Task, err = ts.Get(ctx, taskID); err != nil {
			return err
		}
		out.History, err = s.history(ctx, qq, p.TenantID, taskID)
		return err
	})
	return out, err
}

func (s *Service) submitLocked(ctx context.Context, tx pgx.Tx, qq *q.Queries, p authz.Principal, t q.ReviewLockTaskRow, notes *string) (int32, error) {
	if err := s.openReview(ctx, tx, qq, p, t, notes); err != nil {
		return 0, err
	}
	nv, err := qq.ReviewSetTaskStatus(ctx, q.ReviewSetTaskStatusParams{TenantID: p.TenantID, ID: t.ID,
		Version: t.Version, Status: tasks.StatusReview})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return 0, errVersionMismatch
		}
		return 0, err
	}
	if err := tasks.RestoreSubtasksWithParent(ctx, tx, p.TenantID, t.ID); err != nil {
		return 0, err
	}
	if err := audit.Record(ctx, tx, audit.Event{Action: "task.submit", EntityType: audit.EntityTask, EntityID: t.ID,
		Before: taskAudit(t.Status, t.Version, t.CompletedAt.Valid), After: taskAudit(tasks.StatusReview, nv, false)}); err != nil {
		return 0, err
	}
	if err := collab.EmitStatusChanged(ctx, tx, s.Events, p.TenantID, t.ID, &p.UserID, t.Status, tasks.StatusReview); err != nil {
		return 0, err
	}
	return nv, nil
}

func (s *Service) openReview(ctx context.Context, tx pgx.Tx, qq *q.Queries, p authz.Principal, t q.ReviewLockTaskRow, notes *string) error {
	taskID := t.ID
	subject, tenantRole := p.UserID, string(p.TenantRole)
	divisionRole, _ := p.RoleIn(t.DivisionID)
	subjectDivisionRole := string(divisionRole)
	if t.AssigneeID != nil {
		subject, tenantRole, subjectDivisionRole = *t.AssigneeID, t.AssigneeTenantRole.String, t.AssigneeDivisionRole.String
	}
	route, ok, err := reviewroute.Load(ctx, qq, p.TenantID, reviewroute.Task{ID: t.ID, DivisionID: t.DivisionID,
		KpiID: t.KpiID, ProjectID: t.ProjectID, AssigneeID: &subject, AssigneeTenantRole: tenantRole,
		AssigneeDivisionRole: subjectDivisionRole}, p.UserID)
	if err != nil {
		return err
	}
	if !ok {
		return errNoReviewer
	}
	reviewID, err := s.insertReview(ctx, tx, qq, p, t, subject, route, notes)
	if err != nil {
		return err
	}
	return collab.Emit(ctx, tx, s.Events, collab.Event{TenantID: p.TenantID, Kind: collab.EventReviewRequested, TaskID: taskID,
		SourceID: reviewID, ActorID: &p.UserID, UserIDs: route.Reviewers})
}

func (s *Service) insertReview(ctx context.Context, tx pgx.Tx, qq *q.Queries, p authz.Principal, t q.ReviewLockTaskRow,
	subject uuid.UUID, route reviewroute.Route, notes *string) (uuid.UUID, error) {
	taskID := t.ID
	no, err := qq.ReviewNextSubmissionNo(ctx, q.ReviewNextSubmissionNoParams{TenantID: p.TenantID, TaskID: taskID})
	if err != nil {
		return uuid.Nil(), err
	}
	var sn pgtype.Text
	if notes != nil {
		sn = pgtype.Text{String: *notes, Valid: true}
	}
	reviewID, err := qq.InsertReview(ctx, q.InsertReviewParams{TenantID: p.TenantID, TaskID: taskID, DivisionID: t.DivisionID,
		SubmissionNo: no, AssigneeID: subject, SubmittedBy: p.UserID, ReviewerPool: string(route.Pool), SubmitNotes: sn})
	if err != nil {
		return uuid.Nil(), err
	}
	if route.Pool == PoolDesignated {
		if err := qq.InsertReviewReviewers(ctx, q.InsertReviewReviewersParams{TenantID: p.TenantID, ReviewID: reviewID,
			UserIds: route.Reviewers}); err != nil {
			return uuid.Nil(), err
		}
	}
	after := audit.Fields{"task_id": taskID.String(), "submission_no": no, "status": StatusPending,
		"reviewer_pool": string(route.Pool), "assignee_id": subject.String(), "submit_notes_length": noteLen(notes)}
	if route.Pool == PoolDesignated || route.Pool == PoolTask {
		after["reviewer_count"] = len(route.Reviewers)
	}
	return reviewID, audit.Record(ctx, tx, audit.Event{Action: "review.submit", EntityType: audit.EntityReview, EntityID: reviewID, After: after})
}

func hasContent(notes *string) bool {
	return notes != nil && collab.NoteExcerpt(*notes) != ""
}

func noteLen(s *string) int {
	if s == nil {
		return 0
	}
	return len([]rune(*s))
}

func (s *Service) approveYearOpen(ctx context.Context, qq *q.Queries, p authz.Principal, kpiID *uuid.UUID) error {
	if kpiID == nil || p.IsAdmin() {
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
		newStatus, taskStatus = StatusRevisionRequested, tasks.StatusInProgress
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
		if _, err := authz.DivisionScope(ctx, r.DivisionID); err != nil {
			return err
		}
		t, err := qq.ReviewLockTask(ctx, q.ReviewLockTaskParams{TenantID: p.TenantID, ID: r.TaskID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if r, err = qq.GetReviewDetail(ctx, q.GetReviewDetailParams{TenantID: p.TenantID, ID: reviewID}); err != nil {
			return notFoundIfNoRows(err)
		}
		rv := s.detailFrom(r)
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
		if decision != DecisionApprove && !hasContent(notes) {
			return errNotesRequired()
		}
		if t.Status != tasks.StatusReview && t.Status != tasks.StatusDone {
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
		if hasContent(notes) {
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
			Version: t.Version, Status: taskStatus, RevisionRequested: decision == DecisionRequestRevision})
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return errVersionMismatch
			}
			return err
		}
		if err := tasks.RestoreSubtasksWithParent(ctx, tx, p.TenantID, rv.TaskID); err != nil {
			return err
		}
		if err := audit.Record(ctx, tx, audit.Event{Action: "review.decide", EntityType: audit.EntityReview, EntityID: reviewID,
			Before: audit.Fields{"status": StatusPending, "decided_by": nil},
			After: audit.Fields{"status": newStatus, "decided_by": p.UserID.String(), "decision": decision,
				"task_id": rv.TaskID.String(), "notes_length": noteLen(notes)}}); err != nil {
			return err
		}
		if err := audit.Record(ctx, tx, audit.Event{Action: "task.review_decision", EntityType: audit.EntityTask, EntityID: rv.TaskID,
			Before: decisionAudit(reviewID, t),
			After:  taskAudit(taskStatus, nv, taskStatus == tasks.StatusDone)}); err != nil {
			return err
		}
		pics, err := qq.TaskAssigneeIDs(ctx, q.TaskAssigneeIDsParams{TenantID: p.TenantID, ID: rv.TaskID})
		if err != nil {
			return err
		}
		if err := collab.EmitReviewDecided(ctx, tx, s.Events, collab.Event{TenantID: p.TenantID, TaskID: rv.TaskID,
			SourceID: reviewID, ActorID: &p.UserID, UserIDs: collab.Added(nil, append(pics, rv.SubmittedBy.ID)), Decision: newStatus},
			t.Status, taskStatus); err != nil {
			return err
		}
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
