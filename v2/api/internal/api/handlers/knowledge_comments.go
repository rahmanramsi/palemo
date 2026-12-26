package handlers

import (
	"context"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/knowledge"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

func knowCommentOut(c knowledge.Comment) gen.KnowledgeComment {
	return gen.KnowledgeComment{
		Id: c.ID, ParentId: nullStr(c.ParentID), Author: c.Author, AuthorId: nullableOf(c.AuthorID), CreatedAt: nullableTime(c.CreatedAt),
		Text: c.Text, Resolved: c.Resolved, AnchorText: nullStr(c.Anchor), GroupId: nullStr(c.GroupID), Detached: c.Detached,
		Version: c.Version, EditedAt: nullableTime(c.EditedAt), CanEdit: c.CanEdit,
	}
}

func (h *KnowledgeHandlers) ListKnowledgeComments(ctx context.Context, req gen.ListKnowledgeCommentsRequestObject) (gen.ListKnowledgeCommentsResponseObject, error) {
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	status := ""
	if r := req.Params.Resolved; r != nil {
		status = knowledge.CommentsOpen
		if *r {
			status = knowledge.CommentsResolved
		}
	}
	page, err := h.knowSvc().ListComments(ctx, req.KnowledgeId, status, lq.Cursor, lq.Limit)
	if err != nil {
		return nil, err
	}
	next, prev := pageCursors(page)
	return gen.ListKnowledgeComments200JSONResponse{Body: gen.KnowledgeCommentList{
		Items: mapItems(page.Items, knowCommentOut), NextCursor: next, PrevCursor: prev,
	}, Headers: gen.ListKnowledgeComments200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}
