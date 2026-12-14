package handlers

import (
	"context"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

// ListProjectTypes returns distinct project types for the durations
// dashboard filter (policy: ActionDashboardView, staff 403; projects are
// narrowed to the caller's dashboard divisions in SQL). Owner: integrate.
func (h *DashboardHandlers) ListProjectTypes(ctx context.Context, req gen.ListProjectTypesRequestObject) (gen.ListProjectTypesResponseObject, error) {
	qText, err := nameQuery(req.Params.Q)
	if err != nil {
		return nil, err
	}
	lq, err := listQuery(nil, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	items, err := h.svc().ProjectTypes(ctx, qText, lq.Limit)
	if err != nil {
		return nil, err
	}
	return gen.ListProjectTypes200JSONResponse{Body: gen.ProjectTypeList{Items: items},
		Headers: gen.ListProjectTypes200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}
