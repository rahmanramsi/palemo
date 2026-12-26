package knowledge

import (
	"context"
	"errors"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/canvasdoc"
	"github.com/palemo/palemo/v2/api/internal/docx"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

const (
	CodeCommentGroupTaken = "comment_group_taken"
	CodeCommentLimit      = "comment_limit_reached"

	MaxCommentText   = docx.MaxCommentRunes
	MaxCommentAnchor = docx.MaxCommentAnchor
	maxItemComments  = docx.MaxComments
)

var (
	errCommentGroupTaken = apperr.New(apperr.ErrConflict, CodeCommentGroupTaken, "This passage already has a comment thread.")
	errCommentLimit      = apperr.New(apperr.ErrConflict, CodeCommentLimit, "This item has reached its limit of 500 comments.")
)

type Comment struct {
	ID        string
	ParentID  *string
	AuthorID  *uuid.UUID
	Author    string
	GroupID   *string
	Anchor    *string
	Text      string
	CreatedAt *time.Time
	EditedAt  *time.Time
	Version   int32
	Resolved  bool
	Detached  bool
	CanEdit   bool
}

type itemCommentRow = q.ListKnowledgeItemCommentsRow

func commentOfItem(r itemCommentRow, viewer uuid.UUID, canWrite bool) Comment {
	c := Comment{ID: r.ID.String(), AuthorID: r.AuthorID, Author: r.AuthorName, GroupID: textPtr(r.GroupID), Anchor: textPtr(r.AnchorText),
		Text: r.Body, CreatedAt: tsPtr(r.CreatedAt), EditedAt: tsPtr(r.EditedAt), Version: r.Version, Resolved: r.Resolved, Detached: r.Detached,
		CanEdit: canWrite && r.AuthorID != nil && *r.AuthorID == viewer}
	if r.ParentID != nil {
		parent := r.ParentID.String()
		c.ParentID = &parent
	}
	return c
}

func canWrite(p authz.Principal, res authz.Resource) bool {
	return p.CanReadDivision(res.DivisionID) && authz.Decide(p, authz.ActionKnowledgeWrite, res).Allowed()
}

func resolvedStates(status string) []bool {
	switch status {
	case CommentsOpen:
		return []bool{false}
	case CommentsResolved:
		return []bool{true}
	}
	return []bool{true, false}
}

func listItemComments(ctx context.Context, qq *q.Queries, p authz.Principal, res authz.Resource, id uuid.UUID, status string, cursor *string, limit int) (pagination.Page[Comment], error) {
	groups, err := qq.KnowledgeShownCommentGroups(ctx, q.KnowledgeShownCommentGroupsParams{TenantID: p.TenantID, ItemID: id})
	if err != nil {
		return pagination.Page[Comment]{}, notFoundIfNoRows(err)
	}
	fetch := func(after []string, cursorID uuid.UUID, rowLimit int32, backward bool) ([]itemCommentRow, error) {
		at := time.Unix(0, 0).AddDate(-1960, 0, 0)
		if backward {
			at = farFuture
		}
		if after != nil {
			var err error
			if at, err = cursorAt(after, backward); err != nil {
				return nil, err
			}
		}
		if backward {
			rows, err := qq.ListKnowledgeItemCommentsBefore(ctx, q.ListKnowledgeItemCommentsBeforeParams{ShownGroupIds: groups, TenantID: p.TenantID,
				ItemID: id, ResolvedValues: resolvedStates(status), BeforeAt: ts(at), BeforeID: cursorID, RowLimit: rowLimit})
			return conv(rows, func(r q.ListKnowledgeItemCommentsBeforeRow) itemCommentRow { return itemCommentRow(r) }), err
		}
		return qq.ListKnowledgeItemComments(ctx, q.ListKnowledgeItemCommentsParams{ShownGroupIds: groups, TenantID: p.TenantID,
			ItemID: id, ResolvedValues: resolvedStates(status), AfterAt: ts(at), AfterID: cursorID, RowLimit: rowLimit})
	}
	key := func(r itemCommentRow) ([]string, uuid.UUID) {
		return []string{r.CreatedAt.Time.UTC().Format(time.RFC3339Nano)}, r.ID
	}
	fh := pagination.FilterHash("knowledge_comments:item", pagination.Filters{"knowledge_id": id.String(), "status": status})
	page, err := pagination.Keyset(cursor, limit, fh, key, nil, fetch)
	if err != nil {
		return pagination.Page[Comment]{}, err
	}
	writable := canWrite(p, res)
	return pagination.MapPage(page, func(r itemCommentRow) Comment { return commentOfItem(r, p.UserID, writable) }), nil
}

type commentAccess struct {
	qq   *q.Queries
	p    authz.Principal
	item uuid.UUID
}

func (s *Service) lockComments(ctx context.Context, qq *q.Queries, p authz.Principal, item uuid.UUID) (commentAccess, error) {
	_, _, err := lockForWrite(ctx, qq, p, item)
	return commentAccess{qq: qq, p: p, item: item}, err
}

func (c commentAccess) shown(ctx context.Context, id uuid.UUID) (Comment, error) {
	groups, err := c.qq.KnowledgeShownCommentGroups(ctx, q.KnowledgeShownCommentGroupsParams{TenantID: c.p.TenantID, ItemID: c.item})
	if err != nil {
		return Comment{}, err
	}
	row, err := c.qq.GetKnowledgeItemComment(ctx, q.GetKnowledgeItemCommentParams{ShownGroupIds: groups, TenantID: c.p.TenantID, ItemID: c.item, ID: id})
	if err != nil {
		return Comment{}, notFoundIfNoRows(err)
	}
	return commentOfItem(itemCommentRow(row), c.p.UserID, true), nil
}

func recordComment(ctx context.Context, tx pgx.Tx, item uuid.UUID, action string, before, after audit.Fields) error {
	return audit.Record(ctx, tx, audit.Event{Action: action, EntityType: audit.EntityKnowledgeItem, EntityID: item, Before: before, After: after})
}

func (c commentAccess) refreshOpenCount(ctx context.Context) error {
	_, err := c.qq.RefreshKnowledgeOpenCommentCount(ctx, q.RefreshKnowledgeOpenCommentCountParams{TenantID: c.p.TenantID, ID: c.item})
	return err
}

func (c commentAccess) requireRoom(ctx context.Context, more int) error {
	return requireCommentRoom(ctx, c.qq, c.p.TenantID, c.item, more)
}

func requireCommentRoom(ctx context.Context, qq *q.Queries, tenant, item uuid.UUID, more int) error {
	n, err := qq.CountKnowledgeItemComments(ctx, q.CountKnowledgeItemCommentsParams{TenantID: tenant, ItemID: item})
	if err == nil && int(n)+more > maxItemComments {
		return errCommentLimit
	}
	return err
}

func (c commentAccess) lock(ctx context.Context, id uuid.UUID) (q.LockKnowledgeItemCommentRow, error) {
	row, err := c.qq.LockKnowledgeItemComment(ctx, q.LockKnowledgeItemCommentParams{TenantID: c.p.TenantID, ItemID: c.item, ID: id})
	return row, notFoundIfNoRows(err)
}

func (c commentAccess) lockThread(ctx context.Context, id uuid.UUID) (q.LockKnowledgeItemCommentRow, error) {
	row, err := c.lock(ctx, id)
	if err == nil && row.ParentID != nil {
		return row, apperr.ErrNotFound
	}
	return row, err
}

type NewComment struct {
	GroupID string
	Anchor  string
	Text    string
}

func (s *Service) CreateComment(ctx context.Context, item uuid.UUID, in NewComment) (Comment, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Comment{}, err
	}
	var out Comment
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		c, err := s.lockComments(ctx, q.New(tx), p, item)
		if err != nil {
			return err
		}
		taken, err := c.qq.ExistingKnowledgeCommentGroups(ctx, q.ExistingKnowledgeCommentGroupsParams{TenantID: c.p.TenantID, ItemID: item, GroupIds: []string{in.GroupID}})
		if err != nil {
			return err
		}
		if len(taken) > 0 {
			return errCommentGroupTaken
		}
		if err := c.requireRoom(ctx, 1); err != nil {
			return err
		}
		id := uuid.NewV7()
		added, err := c.qq.InsertKnowledgeCommentThread(ctx, q.InsertKnowledgeCommentThreadParams{TenantID: c.p.TenantID, ItemID: item, ID: id,
			GroupID: in.GroupID, AnchorText: pgtype.Text{String: in.Anchor, Valid: true}, AuthorID: c.p.UserID, Body: in.Text})
		if err != nil {
			return err
		}
		if added == 0 {
			return errCommentGroupTaken
		}
		if err := c.refreshOpenCount(ctx); err != nil {
			return err
		}
		if err := recordComment(ctx, tx, item, "knowledge_item.add_comment", nil, audit.Fields{"comment_id": id.String()}); err != nil {
			return err
		}
		out, err = c.shown(ctx, id)
		return err
	})
	return out, err
}

func (s *Service) ReplyToComment(ctx context.Context, item, thread uuid.UUID, text string) (Comment, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Comment{}, err
	}
	var out Comment
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		c, err := s.lockComments(ctx, q.New(tx), p, item)
		if err != nil {
			return err
		}
		if _, err := c.lockThread(ctx, thread); err != nil {
			return err
		}
		if err := c.requireRoom(ctx, 1); err != nil {
			return err
		}
		id := uuid.NewV7()
		added, err := c.qq.InsertKnowledgeCommentReply(ctx, q.InsertKnowledgeCommentReplyParams{ID: id, AuthorID: c.p.UserID, Body: text,
			TenantID: c.p.TenantID, ItemID: item, ParentID: thread})
		if err != nil {
			return err
		}
		if added == 0 {
			return apperr.ErrNotFound
		}
		if err := recordComment(ctx, tx, item, "knowledge_item.reply_comment", nil, audit.Fields{"comment_id": id.String(), "parent_id": thread.String()}); err != nil {
			return err
		}
		out, err = c.shown(ctx, id)
		return err
	})
	return out, err
}

func (s *Service) EditComment(ctx context.Context, item, id uuid.UUID, version int32, text string) (Comment, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Comment{}, err
	}
	var out Comment
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		c, err := s.lockComments(ctx, q.New(tx), p, item)
		if err != nil {
			return err
		}
		cur, err := c.lock(ctx, id)
		if err != nil {
			return err
		}
		if cur.AuthorID == nil || *cur.AuthorID != c.p.UserID {
			return apperr.ErrForbidden
		}
		next, err := c.qq.UpdateKnowledgeCommentText(ctx, q.UpdateKnowledgeCommentTextParams{Body: text, TenantID: c.p.TenantID, ItemID: item,
			ID: id, AuthorID: c.p.UserID, Version: version})
		if errors.Is(err, pgx.ErrNoRows) {
			return errVersionMismatch
		}
		if err != nil {
			return err
		}
		if err := recordComment(ctx, tx, item, "knowledge_item.edit_comment", audit.Fields{"comment_id": id.String(), "comment_version": cur.Version},
			audit.Fields{"comment_id": id.String(), "comment_version": next}); err != nil {
			return err
		}
		out, err = c.shown(ctx, id)
		return err
	})
	return out, err
}

func (s *Service) SetCommentResolved(ctx context.Context, item, thread uuid.UUID, resolved bool) (Comment, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Comment{}, err
	}
	var out Comment
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		c, err := s.lockComments(ctx, q.New(tx), p, item)
		if err != nil {
			return err
		}
		cur, err := c.lockThread(ctx, thread)
		if err != nil {
			return err
		}
		if cur.ResolvedAt.Valid == resolved {
			out, err = c.shown(ctx, thread)
			return err
		}
		if _, err := c.qq.SetKnowledgeCommentResolved(ctx, q.SetKnowledgeCommentResolvedParams{Resolved: resolved, ActorID: c.p.UserID,
			TenantID: c.p.TenantID, ItemID: item, ID: thread}); err != nil {
			return err
		}
		if err := c.refreshOpenCount(ctx); err != nil {
			return err
		}
		action := "knowledge_item.reopen_comment"
		if resolved {
			action = "knowledge_item.resolve_comment"
		}
		if err := recordComment(ctx, tx, item, action, audit.Fields{"comment_id": thread.String(), "resolved": !resolved},
			audit.Fields{"comment_id": thread.String(), "resolved": resolved}); err != nil {
			return err
		}
		out, err = c.shown(ctx, thread)
		return err
	})
	return out, err
}

func (s *Service) DeleteComment(ctx context.Context, item, id uuid.UUID, version *int32) error {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		c, err := s.lockComments(ctx, q.New(tx), p, item)
		if err != nil {
			return err
		}
		cur, err := c.lock(ctx, id)
		if err != nil {
			return err
		}
		if version != nil && *version != cur.Version {
			return errVersionMismatch
		}
		count := q.CountKnowledgeItemCommentsParams{TenantID: c.p.TenantID, ItemID: item}
		had, err := c.qq.CountKnowledgeItemComments(ctx, count)
		if err != nil {
			return err
		}
		if _, err := c.qq.DeleteKnowledgeComment(ctx, q.DeleteKnowledgeCommentParams{TenantID: c.p.TenantID, ItemID: item, ID: id}); err != nil {
			return err
		}
		has, err := c.qq.CountKnowledgeItemComments(ctx, count)
		if err != nil {
			return err
		}
		if err := c.refreshOpenCount(ctx); err != nil {
			return err
		}
		before := audit.Fields{"comment_id": id.String(), "resolved": cur.ResolvedAt.Valid, "deleted_replies": had - has - 1}
		if cur.ParentID != nil {
			before["parent_id"] = cur.ParentID.String()
		}
		return recordComment(ctx, tx, item, "knowledge_item.delete_comment", before, nil)
	})
}

func takeOverComments(ctx context.Context, qq *q.Queries, tenant, item uuid.UUID, threads []canvasdoc.Comment) error {
	if len(threads) == 0 {
		return nil
	}
	if err := requireCommentRoom(ctx, qq, tenant, item, len(threads)); err != nil {
		return err
	}
	ids := make(map[string]uuid.UUID, len(threads))
	for _, c := range threads {
		ids[c.ID] = uuid.NewV7()
	}
	now := time.Now()
	in := q.InsertImportedKnowledgeCommentsParams{TenantID: tenant, ItemID: item}
	for _, c := range threads {
		parent, group, anchor := uuid.Nil(), c.Group, strings.TrimSpace(deref(c.Anchor))
		if c.ParentID != nil {
			parent, group, anchor = ids[*c.ParentID], "", ""
		}
		in.Ids, in.ParentIds = append(in.Ids, ids[c.ID]), append(in.ParentIds, parent)
		in.GroupIds, in.AnchorTexts = append(in.GroupIds, group), append(in.AnchorTexts, anchor)
		in.AuthorNames, in.Bodies = append(in.AuthorNames, c.Author), append(in.Bodies, c.Text)
		in.CreatedAts = append(in.CreatedAts, ts(importedAt(c, now)))
		in.Resolved = append(in.Resolved, c.Resolved && c.ParentID == nil)
	}
	_, err := qq.InsertImportedKnowledgeComments(ctx, in)
	return err
}
