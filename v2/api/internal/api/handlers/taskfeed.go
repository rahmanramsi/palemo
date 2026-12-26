package handlers

import (
	"context"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/taskfeed"
)

func feedItemOut(it taskfeed.Item) gen.TaskFeedItem {
	out := gen.TaskFeedItem{At: it.At, Count: intconv.SaturateInt32(it.Count),
		Comment: nullable.NewNullNullable[gen.TaskComment](), Activity: nullable.NewNullNullable[gen.ActivityEntry]()}
	if it.Comment != nil {
		out.Kind = gen.TaskFeedItemKind("comment")
		out.Comment = nullable.NewNullableWithValue(commentOut(*it.Comment))
		return out
	}
	out.Kind = gen.TaskFeedItemKind("activity")
	out.Activity = nullable.NewNullableWithValue(activityEntryOut(*it.Activity))
	return out
}

func (h *CollabHandlers) ListTaskFeed(ctx context.Context, req gen.ListTaskFeedRequestObject) (gen.ListTaskFeedResponseObject, error) {
	limit := taskfeed.DefaultLimit
	if l := req.Params.Limit; l != nil {
		if *l < 1 || *l > taskfeed.MaxLimit {
			return nil, errParam("limit", "limit must be between 1 and 50.")
		}
		limit = int(*l)
	}
	kind := taskfeed.KindAll
	if k := req.Params.Kind; k != nil {
		kind = taskfeed.Kind(*k)
		if kind != taskfeed.KindComment && kind != taskfeed.KindActivity {
			return nil, errParam("kind", "kind must be comment or activity.")
		}
	}
	page, err := (&taskfeed.Service{InTx: h.InTx}).List(ctx, req.TaskId, kind, req.Params.Cursor, limit)
	if err != nil {
		return nil, err
	}
	return gen.ListTaskFeed200JSONResponse{Body: gen.TaskFeedList{
		Items: mapItems(page.Items, feedItemOut), NextCursor: nullableStr(page.NextCursor), CanComment: page.CanComment,
	}, Headers: gen.ListTaskFeed200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}
