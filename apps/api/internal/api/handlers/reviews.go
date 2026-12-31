package handlers

import (
	"context"
	"time"
	"uuid"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/org"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/reqctx"
	"github.com/palemo/palemo/api/internal/reviews"
)

type ReviewHandlers struct {
	*Deps
}

func (d *Deps) reviewSvc(ctx context.Context) *reviews.Service {
	return &reviews.Service{InTx: d.InTx, Now: d.NowTime, Today: func() time.Time { return d.TodayFor(ctx) }, Events: d.Events}
}

const reviewMaxNotes = 4000

func reviewPersonOut(p *org.Person) nullable.Nullable[gen.UserSummary] {
	if p == nil {
		return nullable.NewNullNullable[gen.UserSummary]()
	}
	return nullable.NewNullableWithValue(personOut(*p))
}

func reviewerScopeOut(p reviews.Pool) gen.ReviewerScope {
	if p == reviews.PoolTask {
		return gen.ReviewerScopeAssignedReviewers
	}
	return gen.ReviewerScope(p)
}

func reviewersOut(r reviews.Review) *[]gen.UserSummary {
	if r.Pool != reviews.PoolDesignated && r.Pool != reviews.PoolTask {
		return nil
	}
	out := peopleOut(r.Reviewers, maxSummaryItems)
	return &out
}

func reviewOut(ctx context.Context, r reviews.Review, currentAssignee *uuid.UUID) gen.Review {
	var perms *gen.ReviewPermissions
	if p, ok := caller(ctx); ok {
		perms = reviewPerms(p, r, currentAssignee)
	}
	return gen.Review{
		Id: r.ID, TaskId: r.TaskID, SubmissionNo: r.SubmissionNo, Status: gen.ReviewStatus(r.Status),
		ReviewerScope: reviewerScopeOut(r.Pool), Reviewers: reviewersOut(r), SubmittedBy: personOut(r.SubmittedBy),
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
		item.Task = gen.ReviewTask{Id: t.ID, Key: t.Key, Title: t.Title, Priority: gen.TaskPriority(t.Priority), DueDate: nullableDateOut(t.DueDate),
			Assignee: taskAssigneeOut(*t), Assignees: taskAssigneesOut(*t), Context: taskContextOut(*t),
			HasDescription: r.TaskHasDescription}
	}
	return item
}

func (d *Deps) reviewHistoryOfAuthorizedTask(ctx context.Context, taskID uuid.UUID, assignee nullable.Nullable[uuid.UUID]) ([]gen.Review, error) {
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

func reviewNotesIn(n nullable.Nullable[string]) (*string, error) {
	v := &apperr.ValidationError{}
	s, _ := optionalMarkdown(v, "notes", n, reviewMaxNotes)
	return s, v.OrNil()
}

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

func (h *ReviewHandlers) MoveTask(ctx context.Context, req gen.MoveTaskRequestObject) (gen.MoveTaskResponseObject, error) {
	version, present, err := ParseIfMatchOptional(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	v := &apperr.ValidationError{}
	in := reviews.MoveInput{Version: version, CheckVersion: present}
	if b.Status != nil {
		if !b.Status.Valid() {
			v.Add("status", "not_allowed", "Unknown status.")
		}
		s := string(*b.Status)
		in.Status = &s
	}
	in.AfterID, _ = taskIDIn(v, "after_id", b.AfterId)
	in.BeforeID, _ = taskIDIn(v, "before_id", b.BeforeId)
	in.ColumnID = b.ColumnId
	in.Undo = b.UndoMove != nil && *b.UndoMove
	if in.Status == nil && in.AfterID == nil && in.BeforeID == nil && in.ColumnID == nil {
		return nil, errNoFields()
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	res, err := h.reviewSvc(ctx).Move(ctx, req.TaskId, in)
	if err != nil {
		return nil, err
	}
	body := taskDetailOut(ctx, res.Task)
	body.Reviews = reviewsOut(ctx, res.History, res.Task.AssigneeID)
	return gen.MoveTask200JSONResponse{Body: body, Headers: gen.MoveTask200ResponseHeaders{
		ETag: ETag(res.Task.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ReviewHandlers) UpdateReviewNotes(ctx context.Context, req gen.UpdateReviewNotesRequestObject) (gen.UpdateReviewNotesResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	notes, err := reviewNotesIn(req.Body.SubmitNotes)
	if err != nil {
		return nil, err
	}
	r, err := h.reviewSvc(ctx).UpdateSubmitNotes(ctx, req.ReviewId, notes)
	if err != nil {
		return nil, err
	}
	return gen.UpdateReviewNotes200JSONResponse{Body: reviewQueueItemOut(ctx, r),
		Headers: gen.UpdateReviewNotes200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ReviewHandlers) GetReview(ctx context.Context, req gen.GetReviewRequestObject) (gen.GetReviewResponseObject, error) {
	r, err := h.reviewSvc(ctx).Get(ctx, req.ReviewId)
	if err != nil {
		return nil, err
	}
	return gen.GetReview200JSONResponse{Body: reviewQueueItemOut(ctx, r),
		Headers: gen.GetReview200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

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

func (h *ReviewHandlers) UndoReviewDecision(ctx context.Context, req gen.UndoReviewDecisionRequestObject) (gen.UndoReviewDecisionResponseObject, error) {
	r, err := h.reviewSvc(ctx).UndoDecision(ctx, req.ReviewId)
	if err != nil {
		return nil, err
	}
	return gen.UndoReviewDecision200JSONResponse{Body: reviewOut(ctx, r, nil),
		Headers: gen.UndoReviewDecision200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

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
	page, err := h.reviewSvc(ctx).ListMine(ctx, req.Params.DivisionId, status, lq)
	if err != nil {
		return nil, err
	}
	next, prev := pageCursors(page)
	return gen.ListMyReviews200JSONResponse{Body: gen.ReviewQueueList{Items: mapItems(page.Items, func(r reviews.Review) gen.ReviewQueueItem {
		item := reviewQueueItemOut(ctx, r)
		item.Unread = &r.Unread
		return item
	}),
		NextCursor: next, PrevCursor: prev}, Headers: gen.ListMyReviews200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ReviewHandlers) ArchiveTask(ctx context.Context, req gen.ArchiveTaskRequestObject) (gen.ArchiveTaskResponseObject, error) {
	res, err := h.reviewSvc(ctx).SetArchived(ctx, req.TaskId, true)
	if err != nil {
		return nil, err
	}
	body := taskDetailOut(ctx, res.Task)
	body.Reviews = reviewsOut(ctx, res.History, res.Task.AssigneeID)
	return gen.ArchiveTask200JSONResponse{Body: body, Headers: gen.ArchiveTask200ResponseHeaders{
		ETag: ETag(res.Task.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ReviewHandlers) UnarchiveTask(ctx context.Context, req gen.UnarchiveTaskRequestObject) (gen.UnarchiveTaskResponseObject, error) {
	res, err := h.reviewSvc(ctx).SetArchived(ctx, req.TaskId, false)
	if err != nil {
		return nil, err
	}
	body := taskDetailOut(ctx, res.Task)
	body.Reviews = reviewsOut(ctx, res.History, res.Task.AssigneeID)
	return gen.UnarchiveTask200JSONResponse{Body: body, Headers: gen.UnarchiveTask200ResponseHeaders{
		ETag: ETag(res.Task.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}
