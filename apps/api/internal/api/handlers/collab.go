package handlers

import (
	"context"
	"strings"
	"unicode/utf8"
	"uuid"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/collab"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/reqctx"
)

type CollabHandlers struct{ *Deps }

func (h *CollabHandlers) svc() *collab.Service {
	return &collab.Service{InTx: h.InTx, Events: h.Events, Files: h.fileSvc()}
}

func collabPersonOut(p collab.Person) gen.UserSummary {
	out := gen.UserSummary{Id: p.ID, Name: p.Name}
	if p.TenantRole != "" {
		out.TenantRole = nullable.NewNullableWithValue(gen.TenantRole(p.TenantRole))
	}
	return out
}

func commentOut(c collab.Comment) gen.TaskComment {
	return gen.TaskComment{
		Id: c.ID, TaskId: c.TaskID, Author: collabPersonOut(c.Author), Body: c.Body, CreatedAt: c.CreatedAt,
		EditedAt: nullableTime(c.EditedAt), Deleted: c.Deleted, Version: c.Version, CanEdit: c.CanEdit,
		CanDelete: c.CanDelete, Mentions: mapItems(c.Mentions, collabPersonOut),
	}
}

func followOut(s collab.FollowState) gen.TaskFollow {
	out := gen.TaskFollow{Following: s.Following, CanComment: s.CanComment}
	if s.Reason != nil {
		r := gen.TaskFollowReason(*s.Reason)
		out.Reason = &r
	}
	return out
}

func (h *CollabHandlers) ListTaskComments(ctx context.Context, req gen.ListTaskCommentsRequestObject) (gen.ListTaskCommentsResponseObject, error) {
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	page, err := h.svc().ListComments(ctx, req.TaskId, lq.Cursor, lq.Limit)
	if err != nil {
		return nil, err
	}
	next, prev := pageCursors(page.Page)
	return gen.ListTaskComments200JSONResponse{Body: gen.TaskCommentList{
		Items: mapItems(page.Items, commentOut), NextCursor: next, PrevCursor: prev, CanComment: page.CanComment,
	}, Headers: gen.ListTaskComments200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) CreateTaskComment(ctx context.Context, req gen.CreateTaskCommentRequestObject) (gen.CreateTaskCommentResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	c, err := h.svc().CreateComment(ctx, req.TaskId, req.Body.Body)
	if err != nil {
		return nil, err
	}
	return gen.CreateTaskComment201JSONResponse{Body: commentOut(c), Headers: gen.CreateTaskComment201ResponseHeaders{
		ETag: ETag(c.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) UpdateTaskComment(ctx context.Context, req gen.UpdateTaskCommentRequestObject) (gen.UpdateTaskCommentResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	c, err := h.svc().UpdateComment(ctx, req.TaskId, req.CommentId, version, req.Body.Body)
	if err != nil {
		return nil, err
	}
	return gen.UpdateTaskComment200JSONResponse{Body: commentOut(c), Headers: gen.UpdateTaskComment200ResponseHeaders{
		ETag: ETag(c.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) DeleteTaskComment(ctx context.Context, req gen.DeleteTaskCommentRequestObject) (gen.DeleteTaskCommentResponseObject, error) {
	version, present, err := ParseIfMatchOptional(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if err := h.svc().DeleteComment(ctx, req.TaskId, req.CommentId, version, present); err != nil {
		return nil, err
	}
	return gen.DeleteTaskComment204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) ListTaskCommentRevisions(ctx context.Context, req gen.ListTaskCommentRevisionsRequestObject) (gen.ListTaskCommentRevisionsResponseObject, error) {
	rs, err := h.svc().ListRevisions(ctx, req.TaskId, req.CommentId)
	if err != nil {
		return nil, err
	}
	return gen.ListTaskCommentRevisions200JSONResponse{Body: gen.TaskCommentRevisionList{
		Items: mapItems(rs, func(r collab.Revision) gen.TaskCommentRevision {
			return gen.TaskCommentRevision{Id: r.ID, Body: r.Body, ReplacedAt: r.ReplacedAt}
		}),
	}, Headers: gen.ListTaskCommentRevisions200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) GetTaskFollow(ctx context.Context, req gen.GetTaskFollowRequestObject) (gen.GetTaskFollowResponseObject, error) {
	st, err := h.svc().Follow(ctx, req.TaskId, collab.FollowRead)
	if err != nil {
		return nil, err
	}
	return gen.GetTaskFollow200JSONResponse{Body: followOut(st), Headers: gen.GetTaskFollow200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) FollowTask(ctx context.Context, req gen.FollowTaskRequestObject) (gen.FollowTaskResponseObject, error) {
	st, err := h.svc().Follow(ctx, req.TaskId, collab.FollowOn)
	if err != nil {
		return nil, err
	}
	return gen.FollowTask200JSONResponse{Body: followOut(st), Headers: gen.FollowTask200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) UnfollowTask(ctx context.Context, req gen.UnfollowTaskRequestObject) (gen.UnfollowTaskResponseObject, error) {
	st, err := h.svc().Follow(ctx, req.TaskId, collab.FollowOff)
	if err != nil {
		return nil, err
	}
	return gen.UnfollowTask200JSONResponse{Body: followOut(st), Headers: gen.UnfollowTask200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) ListMentionCandidates(ctx context.Context, req gen.ListMentionCandidatesRequestObject) (gen.ListMentionCandidatesResponseObject, error) {
	query := ""
	if req.Params.Q != nil {
		query = strings.TrimSpace(*req.Params.Q)
		if query == "" {
			return nil, errParam("q", "q must not be blank.")
		}
		if !utf8.ValidString(query) || hasControl(query) {
			return nil, errParam("q", "q contains characters that are not allowed.")
		}
	}
	limit := 8
	if req.Params.Limit != nil {
		if *req.Params.Limit < 1 || *req.Params.Limit > collab.MaxCandidates {
			return nil, errParam("limit", "limit must be between 1 and 20.")
		}
		limit = int(*req.Params.Limit)
	}
	ps, err := h.svc().MentionCandidates(ctx, req.TaskId, query, limit)
	if err != nil {
		return nil, err
	}
	return gen.ListMentionCandidates200JSONResponse{Body: gen.MentionCandidateList{Items: mapItems(ps, collabPersonOut)},
		Headers: gen.ListMentionCandidates200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func notificationOut(n collab.Notification) gen.Notification {
	out := gen.Notification{Id: n.ID, Kind: gen.NotificationKind(n.Kind), CreatedAt: n.CreatedAt,
		Read: n.Read, Actor: nullable.NewNullNullable[gen.UserSummary](), CommentId: nullable.NewNullNullable[uuid.UUID](),
		TaskStatus: nullable.NewNullNullable[gen.TaskStatus](), Digest: nullable.NewNullNullable[gen.NotificationDigest](),
		ArchivedAt: nullableTime(n.ArchivedAt), ReturnedAt: nullableTime(n.ReturnedAt), SnoozedUntil: nullableTime(n.SnoozedUntil),
		NoteExcerpt: nullableStr(n.NoteExcerpt)}
	if n.Actor != nil {
		out.Actor = nullable.NewNullableWithValue(collabPersonOut(*n.Actor))
	}
	if n.CommentID != nil {
		out.CommentId = nullable.NewNullableWithValue(*n.CommentID)
	}
	if n.TaskStatus != nil {
		out.TaskStatus = nullable.NewNullableWithValue(gen.TaskStatus(*n.TaskStatus))
	}
	if d := n.Digest; d != nil {
		out.Digest = nullable.NewNullableWithValue(gen.NotificationDigest{OverdueTasks: d.OverdueTasks, PendingReviews: d.PendingReviews})
	}
	return out
}

func groupOut(g collab.NotificationGroup) gen.NotificationGroup {
	latest := notificationOut(g.Latest)
	out := gen.NotificationGroup{SubjectType: gen.NotificationSubjectType(g.SubjectType), SubjectId: g.SubjectID, Latest: latest,
		UnreadCount: g.UnreadCount, TotalCount: g.TotalCount, ReceivedAt: g.ReceivedAt, Task: nullable.NewNullNullable[gen.NotificationTask](),
		Kpi: nullable.NewNullNullable[gen.NotificationKpi](), Division: nullable.NewNullNullable[gen.NotificationDivision](),
		ArchivedAt: nullableTime(g.ArchivedAt), ReturnedFromSnoozeAt: nullableTime(g.ReturnedFromSnoozeAt),
		SnoozedUpdates: nullable.NewNullNullable[int32]()}
	if g.SnoozedUpdates != nil {
		out.SnoozedUpdates = nullable.NewNullableWithValue(*g.SnoozedUpdates)
	}
	if g.Task != nil {
		out.Task = nullable.NewNullableWithValue(gen.NotificationTask{Id: g.Task.ID, Key: g.Task.Key, Title: g.Task.Title,
			Status: gen.TaskStatus(g.Task.Status)})
	}
	if g.Kpi != nil {
		out.Kpi = nullable.NewNullableWithValue(gen.NotificationKpi{Id: g.Kpi.ID, Name: g.Kpi.Name})
	}
	if g.Division != nil {
		out.Division = nullable.NewNullableWithValue(gen.NotificationDivision{Id: g.Division.ID, Name: g.Division.Name})
	}
	return out
}

func (h *CollabHandlers) ListMyNotifications(ctx context.Context, req gen.ListMyNotificationsRequestObject) (gen.ListMyNotificationsResponseObject, error) {
	state := collab.StateActive
	if req.Params.State != nil {
		switch *req.Params.State {
		case gen.NotificationStateArchived:
			state = collab.StateArchived
		case gen.NotificationStateActive:
		default:
			return nil, errParam("state", "state must be active or archived.")
		}
	}
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	filter := collab.FilterAll
	if req.Params.Filter != nil {
		switch *req.Params.Filter {
		case gen.Unread:
			filter = collab.FilterUnread
		case gen.All:
		default:
			return nil, errParam("filter", "filter must be all or unread.")
		}
	}
	page, err := h.svc().Inbox(ctx, req.Params.DivisionId, state, filter, lq.Cursor, lq.Limit)
	if err != nil {
		return nil, err
	}
	next, prev := pageCursors(page)
	return gen.ListMyNotifications200JSONResponse{Body: gen.NotificationGroupList{
		Items: mapItems(page.Items, groupOut), NextCursor: next, PrevCursor: prev,
	}, Headers: gen.ListMyNotifications200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) GetMyUnreadNotificationCount(ctx context.Context, req gen.GetMyUnreadNotificationCountRequestObject) (gen.GetMyUnreadNotificationCountResponseObject, error) {
	c, err := h.svc().UnreadCount(ctx, req.Params.DivisionId)
	if err != nil {
		return nil, err
	}
	if req.Params.IfNoneMatch != nil && etagMatches(*req.Params.IfNoneMatch, c.ETag) {
		return gen.GetMyUnreadNotificationCount304Response{Headers: gen.GetMyUnreadNotificationCount304ResponseHeaders{
			ETag: c.ETag, XRequestId: reqctx.RequestID(ctx)}}, nil
	}
	return gen.GetMyUnreadNotificationCount200JSONResponse{Body: gen.NotificationUnreadCount{Count: c.Count, Capped: c.Capped, OtherDivisionIds: c.OtherDivisionIDs, ReviewDivisionIds: c.ReviewDivisionIDs},
		Headers: gen.GetMyUnreadNotificationCount200ResponseHeaders{ETag: c.ETag, XRequestId: reqctx.RequestID(ctx)}}, nil
}

func etagMatches(header, current string) bool {
	for part := range strings.SplitSeq(header, ",") {
		tag := strings.TrimPrefix(strings.TrimSpace(part), "W/")
		if tag == current || tag == "*" {
			return true
		}
	}
	return false
}

func (h *CollabHandlers) MarkMyNotificationsRead(ctx context.Context, req gen.MarkMyNotificationsReadRequestObject) (gen.MarkMyNotificationsReadResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	if n := len(req.Body.SubjectIds); n < 1 || n > collab.MaxReadSubjects {
		return nil, errParam("subject_ids", "subject_ids must have 1 to 100 entries.")
	}
	if err := h.svc().MarkRead(ctx, req.Body.SubjectIds); err != nil {
		return nil, err
	}
	return gen.MarkMyNotificationsRead204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func notificationSubjects(body *gen.NotificationSubjectsInput) ([]uuid.UUID, error) {
	if body == nil {
		return nil, errEmptyBody
	}
	if n := len(body.SubjectIds); n < 1 || n > collab.MaxReadSubjects {
		return nil, errParam("subject_ids", "subject_ids must have 1 to 100 entries.")
	}
	seen := make(map[uuid.UUID]bool, len(body.SubjectIds))
	for _, id := range body.SubjectIds {
		if seen[id] {
			return nil, errParam("subject_ids", "subject_ids must be unique.")
		}
		seen[id] = true
	}
	return body.SubjectIds, nil
}

func (h *CollabHandlers) MarkMyNotificationsUnread(ctx context.Context, req gen.MarkMyNotificationsUnreadRequestObject) (gen.MarkMyNotificationsUnreadResponseObject, error) {
	ids, err := notificationSubjects(req.Body)
	if err != nil {
		return nil, err
	}
	if err := h.svc().MarkUnread(ctx, req.Params.DivisionId, ids); err != nil {
		return nil, err
	}
	return gen.MarkMyNotificationsUnread204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) ArchiveMyNotifications(ctx context.Context, req gen.ArchiveMyNotificationsRequestObject) (gen.ArchiveMyNotificationsResponseObject, error) {
	ids, err := notificationSubjects(req.Body)
	if err != nil {
		return nil, err
	}
	if err := h.svc().Archive(ctx, req.Params.DivisionId, ids); err != nil {
		return nil, err
	}
	return gen.ArchiveMyNotifications204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) UnarchiveMyNotifications(ctx context.Context, req gen.UnarchiveMyNotificationsRequestObject) (gen.UnarchiveMyNotificationsResponseObject, error) {
	ids, err := notificationSubjects(req.Body)
	if err != nil {
		return nil, err
	}
	if err := h.svc().Unarchive(ctx, req.Params.DivisionId, ids); err != nil {
		return nil, err
	}
	return gen.UnarchiveMyNotifications204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) BulkMyNotifications(ctx context.Context, req gen.BulkMyNotificationsRequestObject) (gen.BulkMyNotificationsResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	if !req.Body.Action.Valid() || !collab.BulkAction(string(req.Body.Action)) {
		v := &apperr.ValidationError{}
		v.Add("action", "not_allowed", "Unknown action.")
		return nil, v
	}
	res, err := h.svc().Bulk(ctx, req.Params.DivisionId, string(req.Body.Action), h.NowTime())
	if err != nil {
		return nil, err
	}
	undo := nullable.NewNullNullable[string]()
	if res.UndoToken != nil {
		undo = nullable.NewNullableWithValue(*res.UndoToken)
	}
	if res.Queued {
		return gen.BulkMyNotifications202JSONResponse{Body: gen.NotificationBulkResult{Status: gen.NotificationBulkResultStatusQueued,
			JobId: nullable.NewNullableWithValue(res.JobID), UndoToken: undo}, Headers: gen.BulkMyNotifications202ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
	}
	return gen.BulkMyNotifications200JSONResponse{Body: gen.NotificationBulkResult{Status: gen.NotificationBulkResultStatusDone,
		JobId: nullable.NewNullNullable[string](), UndoToken: undo}, Headers: gen.BulkMyNotifications200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) UnfollowArchiveMyNotifications(ctx context.Context, req gen.UnfollowArchiveMyNotificationsRequestObject) (gen.UnfollowArchiveMyNotificationsResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	include := req.Body.IncludeSubtasks != nil && *req.Body.IncludeSubtasks
	res, err := h.svc().UnfollowArchive(ctx, req.Params.DivisionId, req.Body.SubjectId, include, h.NowTime())
	if err != nil {
		return nil, err
	}
	undo := nullable.NewNullNullable[string]()
	if res.UndoToken != nil {
		undo = nullable.NewNullableWithValue(*res.UndoToken)
	}
	return gen.UnfollowArchiveMyNotifications200JSONResponse{Body: gen.UnfollowArchiveResult{ArchivedSubjectIds: res.ArchivedSubjectIDs,
		UndoToken: undo}, Headers: gen.UnfollowArchiveMyNotifications200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) UndoMyNotifications(ctx context.Context, req gen.UndoMyNotificationsRequestObject) (gen.UndoMyNotificationsResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	if err := h.svc().Undo(ctx, req.Params.DivisionId, req.Body.UndoToken, h.NowTime()); err != nil {
		return nil, err
	}
	return gen.UndoMyNotifications204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func followerListOut(l collab.FollowerList) gen.TaskFollowerList {
	items := make([]gen.TaskFollower, 0, len(l.Items))
	for _, f := range l.Items {
		items = append(items, gen.TaskFollower{User: collabPersonOut(f.Person), Reason: gen.TaskFollowReason(f.Reason),
			AddedBy: nullableOf(f.AddedBy)})
	}
	return gen.TaskFollowerList{Items: items, CanManage: l.CanManage}
}

func (h *CollabHandlers) ListTaskFollowers(ctx context.Context, req gen.ListTaskFollowersRequestObject) (gen.ListTaskFollowersResponseObject, error) {
	l, err := h.svc().Followers(ctx, req.TaskId)
	if err != nil {
		return nil, err
	}
	return gen.ListTaskFollowers200JSONResponse{Body: followerListOut(l),
		Headers: gen.ListTaskFollowers200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) AddTaskFollower(ctx context.Context, req gen.AddTaskFollowerRequestObject) (gen.AddTaskFollowerResponseObject, error) {
	l, err := h.svc().SetFollower(ctx, req.TaskId, req.UserId, true)
	if err != nil {
		return nil, err
	}
	return gen.AddTaskFollower200JSONResponse{Body: followerListOut(l),
		Headers: gen.AddTaskFollower200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) RemoveTaskFollower(ctx context.Context, req gen.RemoveTaskFollowerRequestObject) (gen.RemoveTaskFollowerResponseObject, error) {
	l, err := h.svc().SetFollower(ctx, req.TaskId, req.UserId, false)
	if err != nil {
		return nil, err
	}
	return gen.RemoveTaskFollower200JSONResponse{Body: followerListOut(l),
		Headers: gen.RemoveTaskFollower200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}
