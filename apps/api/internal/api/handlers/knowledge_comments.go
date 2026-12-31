package handlers

import (
	"context"
	"strings"
	"unicode/utf8"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/knowledge"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/intconv"
	"github.com/palemo/palemo/api/internal/platform/reqctx"
	"github.com/palemo/palemo/api/internal/richdoc"
)

func knowCommentOut(c knowledge.Comment) gen.KnowledgeComment {
	return gen.KnowledgeComment{
		Id: c.ID, ParentId: nullStr(c.ParentID), Author: c.Author, AuthorId: nullableOf(c.AuthorID), CreatedAt: nullableTime(c.CreatedAt),
		Text: c.Text, Resolved: c.Resolved, AnchorText: nullStr(c.Anchor), GroupId: nullStr(c.GroupID), Detached: c.Detached,
		Version: c.Version, EditedAt: nullableTime(c.EditedAt), CanEdit: c.CanEdit, CanDelete: c.CanDelete, CanResolve: c.CanResolve, Passage: knowPassageOut(c.Passage),
	}
}

func knowPassageOut(p *richdoc.Passage) nullable.Nullable[gen.KnowledgePassage] {
	if p == nil {
		return nullable.NewNullNullable[gen.KnowledgePassage]()
	}
	return nullable.NewNullableWithValue(gen.KnowledgePassage{Exact: p.Exact, Prefix: p.Prefix, Suffix: p.Suffix, Nth: intconv.SaturateInt32(p.Nth)})
}

func knowPassageIn(v *apperr.ValidationError, p *gen.KnowledgePassage) *richdoc.Passage {
	if p == nil {
		return nil
	}
	if strings.TrimSpace(p.Exact) == "" {
		v.Add("passage.exact", "required", "Must not be empty.")
	}
	if utf8.RuneCountInString(p.Exact) > richdoc.MaxPassageRunes {
		v.Add("passage.exact", "too_long", "Too long.")
	}
	if utf8.RuneCountInString(p.Prefix) > richdoc.MaxContextRunes {
		v.Add("passage.prefix", "too_long", "Too long.")
	}
	if utf8.RuneCountInString(p.Suffix) > richdoc.MaxContextRunes {
		v.Add("passage.suffix", "too_long", "Too long.")
	}
	if p.Nth < 0 || p.Nth > richdoc.MaxPassageNth {
		v.Add("passage.nth", "out_of_range", "Out of range.")
	}
	return &richdoc.Passage{Exact: p.Exact, Prefix: p.Prefix, Suffix: p.Suffix, Nth: int(p.Nth)}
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
