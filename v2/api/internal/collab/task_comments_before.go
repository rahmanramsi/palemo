package collab

import (
	"context"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

func TaskCommentsBefore(ctx context.Context, tx pgx.Tx, p authz.Principal, taskID uuid.UUID, at pgtype.Timestamptz, id uuid.UUID, limit int32) (comments []Comment, mayComment bool, err error) {
	qq := q.New(tx)
	_, res, err := requireTaskRead(ctx, qq, p, taskID)
	if err != nil {
		return nil, false, err
	}
	rows, err := qq.ListTaskCommentsBefore(ctx, q.ListTaskCommentsBeforeParams{TenantID: p.TenantID, TaskID: taskID,
		BeforeAt: at, BeforeID: id, RowLimit: limit})
	if err != nil {
		return nil, false, err
	}
	mayComment = canComment(p, res)
	comments, err = (&Service{}).withMentions(ctx, qq, p, mayComment,
		convRows(rows, func(r q.ListTaskCommentsBeforeRow) q.ListTaskCommentsAfterRow { return q.ListTaskCommentsAfterRow(r) }))
	return comments, mayComment, err
}
