package knowledge

import (
	"context"
	"errors"
	"strconv"
	"uuid"

	"encoding/json/v2"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/docx"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

const (
	CommentsOpen     = "open"
	CommentsResolved = "resolved"
)

func resolvedValues(status string) []string {
	switch status {
	case CommentsOpen:
		return []string{"false"}
	case CommentsResolved:
		return []string{"true"}
	}
	return []string{"true", "false"}
}

type commentRow struct {
	Ord     int32
	Comment docx.Comment
}

func decodeComments[R any](rows []R, get func(R) (int32, []byte)) ([]commentRow, error) {
	out := make([]commentRow, 0, len(rows))
	for _, r := range rows {
		ord, raw := get(r)
		var c docx.Comment
		if err := json.Unmarshal(raw, &c); err != nil {
			return nil, err
		}
		out = append(out, commentRow{Ord: ord, Comment: c})
	}
	return out, nil
}

func (s *Service) ListComments(ctx context.Context, id uuid.UUID, status string, cursor *string, limit int) (pagination.Page[docx.Comment], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[docx.Comment]{}, err
	}
	fh := pagination.FilterHash("knowledge_comments:document", pagination.Filters{"knowledge_id": id.String(), "status": status})
	var out pagination.Page[docx.Comment]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := s.requireRead(ctx, qq, p, id); err != nil {
			return err
		}
		source, err := qq.KnowledgeCommentSource(ctx, q.KnowledgeCommentSourceParams{TenantID: p.TenantID, ItemID: id})
		if errors.Is(err, pgx.ErrNoRows) {
			out = pagination.Page[docx.Comment]{Items: []docx.Comment{}}
			return nil
		}
		if err != nil {
			return err
		}
		fetch := func(after []string, cursorID uuid.UUID, rowLimit int32, backward bool) ([]commentRow, error) {
			at := int64(0)
			if backward {
				at = docx.MaxComments + 1
			}
			if after != nil {
				if len(after) != 1 || cursorID != source {
					return nil, pagination.ErrInvalidCursor
				}
				n, err := strconv.ParseInt(after[0], 10, 32)
				if err != nil || n < 1 || n > docx.MaxComments+1 {
					return nil, pagination.ErrInvalidCursor
				}
				at = n
			}
			if backward {
				rs, err := qq.ListKnowledgeCommentsBefore(ctx, q.ListKnowledgeCommentsBeforeParams{TenantID: p.TenantID,
					ItemID: id, SourceID: source, BeforeOrd: intconv.SaturateInt32(int(at)), ResolvedValues: resolvedValues(status), RowLimit: rowLimit})
				if err != nil {
					return nil, err
				}
				return decodeComments(rs, func(r q.ListKnowledgeCommentsBeforeRow) (int32, []byte) { return r.Ord, r.Comment })
			}
			rs, err := qq.ListKnowledgeComments(ctx, q.ListKnowledgeCommentsParams{TenantID: p.TenantID,
				ItemID: id, SourceID: source, AfterOrd: intconv.SaturateInt32(int(at)), ResolvedValues: resolvedValues(status), RowLimit: rowLimit})
			if err != nil {
				return nil, err
			}
			return decodeComments(rs, func(r q.ListKnowledgeCommentsRow) (int32, []byte) { return r.Ord, r.Comment })
		}
		key := func(r commentRow) ([]string, uuid.UUID) {
			return []string{strconv.Itoa(int(r.Ord))}, source
		}
		page, err := pagination.Keyset(cursor, limit, fh, key, nil, fetch)
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, func(r commentRow) docx.Comment { return r.Comment })
		return nil
	})
	return out, err
}
