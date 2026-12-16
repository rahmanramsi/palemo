package handlers

import (
	"context"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/projects"
)

func boardColumnsOut(cs projects.BoardColumns) gen.BoardColumnList {
	items := make([]gen.BoardColumn, 0, len(cs.Items))
	for _, c := range cs.Items {
		items = append(items, gen.BoardColumn{Id: nullableOf(c.ID), Name: c.Name, Category: gen.BoardColumnCategory(c.Category)})
	}
	return gen.BoardColumnList{Customized: cs.Customized, CanManage: cs.CanManage, Items: items}
}

func (h *ProjectHandlers) ListBoardColumns(ctx context.Context, req gen.ListBoardColumnsRequestObject) (gen.ListBoardColumnsResponseObject, error) {
	cs, err := h.projSvc(ctx).ListBoardColumns(ctx, req.ProjectId)
	if err != nil {
		return nil, err
	}
	return gen.ListBoardColumns200JSONResponse{Body: boardColumnsOut(cs),
		Headers: gen.ListBoardColumns200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ProjectHandlers) ReplaceBoardColumns(ctx context.Context, req gen.ReplaceBoardColumnsRequestObject) (gen.ReplaceBoardColumnsResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	v := &apperr.ValidationError{}
	in := make([]projects.BoardColumn, 0, len(req.Body.Columns))
	for i, c := range req.Body.Columns {
		if !c.Category.Valid() {
			v.Add(apperr.Index("columns", i)+".category", "not_allowed", "Unknown category.")
		}
		in = append(in, projects.BoardColumn{ID: c.Id, Name: c.Name, Category: string(c.Category)})
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	cs, err := h.projSvc(ctx).ReplaceBoardColumns(ctx, req.ProjectId, in)
	if err != nil {
		return nil, err
	}
	return gen.ReplaceBoardColumns200JSONResponse{Body: boardColumnsOut(cs),
		Headers: gen.ReplaceBoardColumns200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}
