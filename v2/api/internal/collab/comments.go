package collab

import (
	"context"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

const (
	AuditCommentCreate = "task_comment.create"
	AuditCommentUpdate = "task_comment.update"
	AuditCommentDelete = "task_comment.delete"
	followCommenter    = "commenter"
	followMention      = "mention"
	followManual       = "manual"
)

var (
	errVersionMismatch = apperr.New(apperr.ErrPrecondition, httpx.CodeVersionMismatch,
		"The resource was changed by someone else. Reload and retry.")
	errCommentDeleted = apperr.New(apperr.ErrConflict, CodeCommentDeleted, "The comment was deleted.")
	errNotAuthor      = authz.Decision{Effect: authz.Deny}.Err()
)

type Comment struct {
	ID        uuid.UUID
	TaskID    uuid.UUID
	Author    Person
	Body      string
	CreatedAt time.Time
	EditedAt  *time.Time
	Deleted   bool
	Version   int32
	CanEdit   bool
	CanDelete bool
	Mentions  []Person
}

type CommentPage struct {
	pagination.Page[Comment]
	CanComment bool
}

type Revision struct {
	ID         uuid.UUID
	Body       string
	ReplacedAt time.Time
}

type commentRow = q.LockTaskCommentRow

func canComment(p authz.Principal, res authz.Resource) bool {
	return authz.Decide(p, authz.ActionTaskComment, res).Allowed()
}

func (s *Service) checkMentions(ctx context.Context, qq *q.Queries, p authz.Principal, t taskRef, ids []uuid.UUID) error {
	if len(ids) == 0 {
		return nil
	}
	readers, err := readersAmong(ctx, qq, p.TenantID, t, ids)
	if err != nil {
		return err
	}
	if len(readers) != len(ids) {
		return mentionDenied()
	}
	return nil
}

func follow(ctx context.Context, qq *q.Queries, tenantID, taskID uuid.UUID, reason string, ids []uuid.UUID) error {
	if len(ids) == 0 {
		return nil
	}
	return qq.FollowTaskResuming(ctx, q.FollowTaskResumingParams{TenantID: tenantID, TaskID: taskID, Reason: reason, UserIds: ids})
}

func (s *Service) CreateComment(ctx context.Context, taskID uuid.UUID, rawBody string) (Comment, error) {
	p, err := principal(ctx)
	if err != nil {
		return Comment{}, err
	}
	body, err := NormalizeBody(rawBody)
	if err != nil {
		return Comment{}, err
	}
	mentions := ParseMentions(body)
	var out Comment
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		t, err := loadTask(ctx, qq, p.TenantID, taskID)
		if err != nil {
			return err
		}
		res, err := callerResource(ctx, qq, p, t)
		if err != nil {
			return err
		}
		if err := authz.Require(ctx, authz.ActionTaskComment, res); err != nil {
			return err
		}
		if err := s.checkMentions(ctx, qq, p, t, mentions); err != nil {
			return err
		}
		r, err := qq.InsertTaskComment(ctx, q.InsertTaskCommentParams{TenantID: p.TenantID, TaskID: taskID, AuthorID: p.UserID, Body: body})
		if err != nil {
			return err
		}
		if err := qq.InsertTaskCommentMentions(ctx, q.InsertTaskCommentMentionsParams{TenantID: p.TenantID, CommentID: r.ID, UserIds: mentions}); err != nil {
			return err
		}
		if err := follow(ctx, qq, p.TenantID, taskID, followCommenter, []uuid.UUID{p.UserID}); err != nil {
			return err
		}
		if err := follow(ctx, qq, p.TenantID, taskID, followMention, without(mentions, p.UserID)); err != nil {
			return err
		}
		if err := audit.Record(ctx, tx, audit.Event{Action: AuditCommentCreate, EntityType: audit.EntityTaskComment, EntityID: r.ID,
			After: audit.Fields{"task_id": taskID.String(), "length": utf8.RuneCountInString(body), "mentions": len(mentions)}}); err != nil {
			return err
		}
		actor := p.UserID
		if err := s.events().Enqueue(ctx, tx, Event{TenantID: p.TenantID, Kind: EventCommentAdded, TaskID: taskID, SourceID: r.ID,
			ActorID: &actor, UserIDs: without(mentions, p.UserID)}); err != nil {
			return err
		}
		out, err = s.commentOut(ctx, qq, p, res, commentRow(r))
		return err
	})
	return out, err
}

func lockComment(ctx context.Context, qq *q.Queries, tenantID, taskID, id uuid.UUID) (commentRow, error) {
	r, err := qq.LockTaskComment(ctx, q.LockTaskCommentParams{TenantID: tenantID, TaskID: taskID, ID: id})
	return r, notFoundIfNoRows(err)
}

func (s *Service) UpdateComment(ctx context.Context, taskID, id uuid.UUID, version int32, rawBody string) (Comment, error) {
	p, err := principal(ctx)
	if err != nil {
		return Comment{}, err
	}
	body, err := NormalizeBody(rawBody)
	if err != nil {
		return Comment{}, err
	}
	mentions := ParseMentions(body)
	var out Comment
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		t, err := loadTask(ctx, qq, p.TenantID, taskID)
		if err != nil {
			return err
		}
		res, err := callerResource(ctx, qq, p, t)
		if err != nil {
			return err
		}
		if err := authz.Require(ctx, authz.ActionTaskComment, res); err != nil {
			return err
		}
		cur, err := lockComment(ctx, qq, p.TenantID, taskID, id)
		if err != nil {
			return err
		}
		if cur.AuthorID != p.UserID {
			return errNotAuthor
		}
		if cur.DeletedAt.Valid {
			return errCommentDeleted
		}
		if cur.Version != version {
			return errVersionMismatch
		}
		before, err := qq.ListTaskCommentMentionIDs(ctx, q.ListTaskCommentMentionIDsParams{TenantID: p.TenantID, CommentID: id})
		if err != nil {
			return err
		}
		added := without(mentions, before...)
		if err := s.checkMentions(ctx, qq, p, t, added); err != nil {
			return err
		}
		if body == cur.Body {
			out, err = s.commentOut(ctx, qq, p, res, cur)
			return err
		}
		if err := qq.InsertTaskCommentRevision(ctx, q.InsertTaskCommentRevisionParams{TenantID: p.TenantID, CommentID: id,
			Body: cur.Body, EditedBy: p.UserID}); err != nil {
			return err
		}
		r, err := qq.UpdateTaskCommentBody(ctx, q.UpdateTaskCommentBodyParams{TenantID: p.TenantID, ID: id, Body: body})
		if err != nil {
			return err
		}
		if err := qq.DeleteTaskCommentMentions(ctx, q.DeleteTaskCommentMentionsParams{TenantID: p.TenantID, CommentID: id}); err != nil {
			return err
		}
		if err := qq.InsertTaskCommentMentions(ctx, q.InsertTaskCommentMentionsParams{TenantID: p.TenantID, CommentID: id, UserIds: mentions}); err != nil {
			return err
		}
		newlyMentioned := without(added, p.UserID)
		if err := follow(ctx, qq, p.TenantID, taskID, followMention, newlyMentioned); err != nil {
			return err
		}
		if err := audit.Record(ctx, tx, audit.Event{Action: AuditCommentUpdate, EntityType: audit.EntityTaskComment, EntityID: id,
			Before: audit.Fields{"task_id": taskID.String(), "length": utf8.RuneCountInString(cur.Body), "mentions": len(before)},
			After:  audit.Fields{"task_id": taskID.String(), "length": utf8.RuneCountInString(body), "mentions": len(mentions)}}); err != nil {
			return err
		}
		if len(newlyMentioned) > 0 {
			actor := p.UserID
			if err := s.events().Enqueue(ctx, tx, Event{TenantID: p.TenantID, Kind: EventCommentEdited, TaskID: taskID, SourceID: id,
				ActorID: &actor, UserIDs: newlyMentioned}); err != nil {
				return err
			}
		}
		out, err = s.commentOut(ctx, qq, p, res, commentRow(r))
		return err
	})
	return out, err
}

func (s *Service) DeleteComment(ctx context.Context, taskID, id uuid.UUID, version int32, checkVersion bool) error {
	p, err := principal(ctx)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if _, _, err := requireTaskRead(ctx, qq, p, taskID); err != nil {
			return err
		}
		cur, err := lockComment(ctx, qq, p.TenantID, taskID, id)
		if err != nil {
			return err
		}
		if cur.AuthorID != p.UserID && !p.IsAdmin() {
			return errNotAuthor
		}
		if cur.DeletedAt.Valid {
			return nil
		}
		if checkVersion && cur.Version != version {
			return errVersionMismatch
		}
		if err := qq.SoftDeleteTaskComment(ctx, q.SoftDeleteTaskCommentParams{TenantID: p.TenantID, ID: id, DeletedBy: &p.UserID}); err != nil {
			return err
		}
		if err := qq.DeleteTaskCommentRevisions(ctx, q.DeleteTaskCommentRevisionsParams{TenantID: p.TenantID, CommentID: id}); err != nil {
			return err
		}
		if err := qq.DeleteTaskCommentMentions(ctx, q.DeleteTaskCommentMentionsParams{TenantID: p.TenantID, CommentID: id}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Event{Action: AuditCommentDelete, EntityType: audit.EntityTaskComment, EntityID: id,
			Before: audit.Fields{"task_id": taskID.String(), "length": utf8.RuneCountInString(cur.Body)},
			After:  audit.Fields{"task_id": taskID.String(), "moderated": cur.AuthorID != p.UserID}})
	})
}

func (s *Service) commentOut(ctx context.Context, qq *q.Queries, p authz.Principal, res authz.Resource, r commentRow) (Comment, error) {
	names, err := qq.CollabUserNames(ctx, q.CollabUserNamesParams{TenantID: p.TenantID, Ids: []uuid.UUID{r.AuthorID}})
	if err != nil {
		return Comment{}, err
	}
	row := q.ListTaskCommentsAfterRow{ID: r.ID, TaskID: r.TaskID, AuthorID: r.AuthorID, Body: r.Body, CreatedAt: r.CreatedAt,
		EditedAt: r.EditedAt, DeletedAt: r.DeletedAt, Version: r.Version}
	if len(names) == 1 {
		row.AuthorName, row.AuthorTenantRole = names[0].DisplayName, names[0].TenantRole
	}
	out, err := s.withMentions(ctx, qq, p, canComment(p, res), []q.ListTaskCommentsAfterRow{row})
	if err != nil {
		return Comment{}, err
	}
	return out[0], nil
}

func (s *Service) withMentions(ctx context.Context, qq *q.Queries, p authz.Principal, mayComment bool, rows []q.ListTaskCommentsAfterRow) ([]Comment, error) {
	ids := make([]uuid.UUID, 0, len(rows))
	for _, r := range rows {
		ids = append(ids, r.ID)
	}
	byComment := map[uuid.UUID][]Person{}
	if len(ids) > 0 {
		ms, err := qq.ListTaskCommentMentions(ctx, q.ListTaskCommentMentionsParams{TenantID: p.TenantID, CommentIds: ids})
		if err != nil {
			return nil, err
		}
		for _, m := range ms {
			byComment[m.CommentID] = append(byComment[m.CommentID], Person{ID: m.UserID, Name: m.DisplayName, TenantRole: m.TenantRole.String})
		}
	}
	out := make([]Comment, 0, len(rows))
	for _, r := range rows {
		deleted := r.DeletedAt.Valid
		c := Comment{ID: r.ID, TaskID: r.TaskID, Author: Person{ID: r.AuthorID, Name: r.AuthorName, TenantRole: r.AuthorTenantRole.String},
			Body: r.Body, CreatedAt: r.CreatedAt.Time.UTC(), EditedAt: tsPtr(r.EditedAt), Deleted: deleted, Version: r.Version,
			Mentions: byComment[r.ID]}
		if c.Mentions == nil {
			c.Mentions = []Person{}
		}
		c.CanEdit = !deleted && mayComment && r.AuthorID == p.UserID
		c.CanDelete = !deleted && (r.AuthorID == p.UserID || p.IsAdmin())
		out = append(out, c)
	}
	return out, nil
}

func (s *Service) ListComments(ctx context.Context, taskID uuid.UUID, cursor *string, limit int) (CommentPage, error) {
	p, err := principal(ctx)
	if err != nil {
		return CommentPage{}, err
	}
	var out CommentPage
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		_, res, err := requireTaskRead(ctx, qq, p, taskID)
		if err != nil {
			return err
		}
		fh := pagination.FilterHash("created_at", pagination.Filters{"task_id": taskID.String()})
		resolve := func(id uuid.UUID) ([]string, error) {
			at, err := qq.TaskCommentCreatedAt(ctx, q.TaskCommentCreatedAtParams{TenantID: p.TenantID, TaskID: taskID, ID: id})
			if err != nil {
				return nil, pagination.ErrInvalidCursor
			}
			return []string{pagination.TimeValue(at)}, nil
		}
		fetch := func(after []string, id uuid.UUID, lim int32, backward bool) ([]q.ListTaskCommentsAfterRow, error) {
			at, err := pagination.TimeBound(after, pagination.After)
			if err != nil {
				return nil, err
			}
			if !backward {
				return qq.ListTaskCommentsAfter(ctx, q.ListTaskCommentsAfterParams{TenantID: p.TenantID, TaskID: taskID,
					AfterAt: at, AfterID: id, RowLimit: lim})
			}
			rs, err := qq.ListTaskCommentsBefore(ctx, q.ListTaskCommentsBeforeParams{TenantID: p.TenantID, TaskID: taskID,
				BeforeAt: at, BeforeID: id, RowLimit: lim})
			return convRows(rs, func(r q.ListTaskCommentsBeforeRow) q.ListTaskCommentsAfterRow { return q.ListTaskCommentsAfterRow(r) }), err
		}
		key := func(r q.ListTaskCommentsAfterRow) ([]string, uuid.UUID) {
			return []string{pagination.TimeValue(r.CreatedAt)}, r.ID
		}
		page, err := pagination.Keyset(cursor, limit, fh, key, resolve, fetch)
		if err != nil {
			return err
		}
		out.CanComment = canComment(p, res)
		items, err := s.withMentions(ctx, qq, p, out.CanComment, page.Items)
		if err != nil {
			return err
		}
		out.Page = pagination.Page[Comment]{Items: items, NextCursor: page.NextCursor, PrevCursor: page.PrevCursor}
		return nil
	})
	return out, err
}

func (s *Service) ListRevisions(ctx context.Context, taskID, id uuid.UUID) ([]Revision, error) {
	p, err := principal(ctx)
	if err != nil {
		return nil, err
	}
	out := []Revision{}
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if _, _, err := requireTaskRead(ctx, qq, p, taskID); err != nil {
			return err
		}
		if _, err := qq.GetTaskComment(ctx, q.GetTaskCommentParams{TenantID: p.TenantID, TaskID: taskID, ID: id}); err != nil {
			return notFoundIfNoRows(err)
		}
		rs, err := qq.ListTaskCommentRevisions(ctx, q.ListTaskCommentRevisionsParams{TenantID: p.TenantID, CommentID: id})
		if err != nil {
			return err
		}
		for _, r := range rs {
			out = append(out, Revision{ID: r.ID, Body: r.Body, ReplacedAt: r.CreatedAt.Time.UTC()})
		}
		return nil
	})
	return out, err
}

func convRows[A, B any](in []A, f func(A) B) []B {
	out := make([]B, 0, len(in))
	for _, a := range in {
		out = append(out, f(a))
	}
	return out
}
