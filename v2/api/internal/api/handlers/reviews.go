package handlers

import (
	"context"
	"time"
	"uuid"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/org"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/reviews"
)

// ReviewHandlers implements the review gate (PLAN phase 3: J-S5, J-S6, J-V1,
// J-V2, J-M3): submitTask, getReview, decideReview, listMyReviews. Service
// layer: internal/reviews. Owner: wave-4 reviews agent (this file and
// reviews_*.go only).
type ReviewHandlers struct {
	*Deps
}

// reviewSvc builds the service with the request clock and tenant calendar.
func (d *Deps) reviewSvc(ctx context.Context) *reviews.Service {
	return &reviews.Service{InTx: d.InTx, Now: d.NowTime, Today: func() time.Time { return d.TodayFor(ctx) }}
}

// Contract limits (TaskSubmit.notes, ReviewDecisionRequest.notes).
const reviewMaxNotes = 4000

// ---- mapping ----------------------------------------------------------

func reviewPersonOut(p *org.Person) nullable.Nullable[gen.UserSummary] {
	if p == nil {
		return nullable.NewNullNullable[gen.UserSummary]()
	}
	return nullable.NewNullableWithValue(personOut(*p))
}

func reviewersOut(r reviews.Review) *[]gen.UserSummary {
	if r.Pool != reviews.PoolDesignated {
		return nil
	}
	out := peopleOut(r.Reviewers, maxSummaryItems)
	return &out
}

// reviewOut maps a review. currentAssignee is the task's current assignee
// (permissions: own work cannot be decided); nil falls back to r.Task.
func reviewOut(ctx context.Context, r reviews.Review, currentAssignee *uuid.UUID) gen.Review {
	var perms *gen.ReviewPermissions
	if p, ok := caller(ctx); ok {
		perms = reviewPerms(p, r, currentAssignee)
	}
	return gen.Review{
		Id: r.ID, TaskId: r.TaskID, SubmissionNo: r.SubmissionNo, Status: gen.ReviewStatus(r.Status),
		ReviewerScope: gen.ReviewerScope(r.Pool), Reviewers: reviewersOut(r), SubmittedBy: personOut(r.SubmittedBy),
		SubmittedAt: r.SubmittedAt, SubmitNotes: nullableStr(r.SubmitNotes), DecidedBy: reviewPersonOut(r.DecidedBy),
		DecidedAt: nullableTimeOut(r.DecidedAt), DecisionNotes: nullableStr(r.DecisionNotes),
		Permissions: perms,
	}
}

func reviewQueueItemOut(ctx context.Context, r reviews.Review) gen.ReviewQueueItem {
	b := reviewOut(ctx, r, nil)
	item := gen.ReviewQueueItem{
		Id: b.Id, TaskId: b.TaskId, SubmissionNo: b.SubmissionNo, Status: b.Status, ReviewerScope: b.ReviewerScope,
		Reviewers: b.Reviewers, SubmittedBy: b.SubmittedBy, SubmittedAt: b.SubmittedAt, SubmitNotes: b.SubmitNotes,
		DecidedBy: b.DecidedBy, DecidedAt: b.DecidedAt, DecisionNotes: b.DecisionNotes, WaitingSeconds: r.WaitingSeconds,
		Permissions: b.Permissions,
	}
	if t := r.Task; t != nil {
		item.Task = gen.ReviewTask{Id: t.ID, Title: t.Title, DueDate: nullableDateOut(t.DueDate),
			Assignee: taskAssigneeOut(*t), Context: taskContextOut(*t)}
	}
	return item
}

// reviewHistory is the J-S6 hook used by TaskHandlers (getTask, updateTask):
// the review history of a task the caller was already authorized to read,
// newest first, at most 100 (TaskDetail.reviews), one tenant-filtered query.
// It does not re-check task visibility.
// assignee is the task's current assignee (TaskDetail.assignee_id).
func (d *Deps) reviewHistory(ctx context.Context, taskID uuid.UUID, assignee nullable.Nullable[uuid.UUID]) ([]gen.Review, error) {
	rs, err := d.reviewSvc(ctx).History(ctx, taskID)
	if err != nil {
		return nil, err
	}
	var cur *uuid.UUID
	if v, err := assignee.Get(); err == nil {
		cur = &v
	}
	return reviewsOut(ctx, rs, cur), nil
}

func reviewsOut(ctx context.Context, rs []reviews.Review, currentAssignee *uuid.UUID) []gen.Review {
	return mapItems(rs, func(r reviews.Review) gen.Review { return reviewOut(ctx, r, currentAssignee) })
}

// reviewNotesIn validates optional notes (≤ 4000 characters, no control
// characters except newlines/tabs); blank → nil.
func reviewNotesIn(n nullable.Nullable[string]) (*string, error) {
	v := &apperr.ValidationError{}
	s, _ := optionalText(v, "notes", n, reviewMaxNotes)
	return s, v.OrNil()
}

// ---- operations ---------------------------------------------------------

// SubmitTask submits a task for review (idempotent, optional If-Match).
func (h *ReviewHandlers) SubmitTask(ctx context.Context, req gen.SubmitTaskRequestObject) (gen.SubmitTaskResponseObject, error) {
	version, present, err := ParseIfMatchOptional(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	var notes *string
	if req.Body != nil {
		if notes, err = reviewNotesIn(req.Body.Notes); err != nil {
			return nil, err
		}
	}
	res, err := h.reviewSvc(ctx).Submit(ctx, req.TaskId, version, present, notes)
	if err != nil {
		return nil, err
	}
	body := taskDetailOut(ctx, res.Task)
	body.Reviews = reviewsOut(ctx, res.History, res.Task.AssigneeID)
	return gen.SubmitTask200JSONResponse{Body: body, Headers: gen.SubmitTask200ResponseHeaders{
		ETag: ETag(res.Task.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// GetReview returns a review with task context.
func (h *ReviewHandlers) GetReview(ctx context.Context, req gen.GetReviewRequestObject) (gen.GetReviewResponseObject, error) {
	r, err := h.reviewSvc(ctx).Get(ctx, req.ReviewId)
	if err != nil {
		return nil, err
	}
	return gen.GetReview200JSONResponse{Body: reviewQueueItemOut(ctx, r),
		Headers: gen.GetReview200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// DecideReview approves, requests a revision or rejects (idempotent).
func (h *ReviewHandlers) DecideReview(ctx context.Context, req gen.DecideReviewRequestObject) (gen.DecideReviewResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	if !req.Body.Decision.Valid() {
		v := &apperr.ValidationError{}
		v.Add("decision", "not_allowed", "Must be approve, request_revision or reject.")
		return nil, v
	}
	notes, err := reviewNotesIn(req.Body.Notes)
	if err != nil {
		return nil, err
	}
	r, err := h.reviewSvc(ctx).Decide(ctx, req.ReviewId, string(req.Body.Decision), notes)
	if err != nil {
		return nil, err
	}
	return gen.DecideReview200JSONResponse{Body: reviewOut(ctx, r, nil),
		Headers: gen.DecideReview200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// ListMyReviews is the caller's review queue (pending or decided).
func (h *ReviewHandlers) ListMyReviews(ctx context.Context, req gen.ListMyReviewsRequestObject) (gen.ListMyReviewsResponseObject, error) {
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	status := reviews.QueuePending
	if req.Params.Status != nil {
		if !req.Params.Status.Valid() {
			return nil, errParam("status", "status must be pending or decided.")
		}
		status = string(*req.Params.Status)
	}
	page, err := h.reviewSvc(ctx).ListMine(ctx, status, lq)
	if err != nil {
		return nil, err
	}
	next, prev := pageCursors(page)
	return gen.ListMyReviews200JSONResponse{Body: gen.ReviewQueueList{Items: mapItems(page.Items, func(r reviews.Review) gen.ReviewQueueItem { return reviewQueueItemOut(ctx, r) }),
		NextCursor: next, PrevCursor: prev}, Headers: gen.ListMyReviews200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}
