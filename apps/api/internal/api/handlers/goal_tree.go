package handlers

import (
	"context"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/objectives"
	"github.com/palemo/palemo/api/internal/platform/intconv"
	"github.com/palemo/palemo/api/internal/platform/reqctx"
)

func (h *ObjectiveHandlers) GetGoalTree(ctx context.Context, req gen.GetGoalTreeRequestObject) (gen.GetGoalTreeResponseObject, error) {
	today := h.TodayFor(ctx)
	year := intconv.SaturateInt32(today.Year())
	if req.Params.Year != nil {
		year = *req.Params.Year
		if year < objMinYear || year > objMaxYear {
			return nil, errParam("year", "year must be between 2000 and 2100.")
		}
	}
	tree, err := h.objSvc(ctx).GoalTree(ctx, year, req.Params.DivisionId)
	if err != nil {
		return nil, err
	}
	p, _ := caller(ctx)
	objective := objOut(ctx, today)
	return gen.GetGoalTree200JSONResponse{Body: gen.GoalTree{Year: tree.Year, Truncated: tree.Truncated,
		Divisions: mapItems(tree.Divisions, func(d objectives.GoalDivision) gen.GoalTreeDivision {
			return gen.GoalTreeDivision{Id: d.ID, Name: d.Name, TaskPrefix: d.TaskPrefix, Vision: nullableStr(d.Vision),
				ArchivedAt: nullableTimeOut(d.ArchivedAt), Permissions: divisionPermsOut(p, d.ID, d.ArchivedAt != nil),
				Loaded: d.Loaded, Truncated: d.Truncated, ObjectiveCount: d.ObjectiveCount, KpiCount: d.KPICount,
				Achievement: pctOut(d.Achievement), Missions: mapItems(d.Missions, missionSummaryOut),
				Objectives: mapItems(d.Objectives, objective)}
		})}, Headers: gen.GetGoalTree200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}
