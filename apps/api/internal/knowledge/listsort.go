package knowledge

import (
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/pagination"
)

const sortUpdatedAt = "updated_at"

type timeBound struct {
	at    pgtype.Timestamptz
	id    uuid.UUID
	limit int32
}

type textBound struct {
	value string
	first bool
	id    uuid.UUID
	limit int32
}

type sortedList struct {
	resolve           pagination.KeysetResolve
	timeAsc, timeDesc func(timeBound) ([]listRow, error)
	textAsc, textDesc func(textBound) ([]listRow, error)
}

func sortValueOf(ctx context.Context, qq *q.Queries, tenant uuid.UUID, sort pagination.Sort, listed func(uuid.UUID) (bool, error)) pagination.KeysetResolve {
	return func(id uuid.UUID) ([]string, error) {
		ok, err := listed(id)
		if errors.Is(err, apperr.ErrNotFound) || err == nil && (!ok || sort.Key == sortUpdatedAt) {
			return nil, pagination.ErrInvalidCursor
		}
		if err != nil {
			return nil, err
		}
		value, err := qq.KnowledgeSortValue(ctx, q.KnowledgeSortValueParams{SortKey: sort.Key, TenantID: tenant, ID: id})
		return []string{value}, err
	}
}

func keysetPage(sort pagination.Sort, cursor *string, limit int, filterHash string, list sortedList) (pagination.Page[listRow], error) {
	key := func(r listRow) ([]string, uuid.UUID) {
		if sort.Key == sortUpdatedAt {
			return []string{r.UpdatedAt.Time.UTC().Format(time.RFC3339Nano)}, r.ID
		}
		return []string{r.SortValue}, r.ID
	}
	fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]listRow, error) {
		ascending := sort.Desc == backward
		if sort.Key == sortUpdatedAt {
			at, err := cursorAt(after, ascending)
			if err != nil {
				return nil, err
			}
			if ascending {
				return list.timeAsc(timeBound{at: ts(at), id: id, limit: limit})
			}
			return list.timeDesc(timeBound{at: ts(at), id: id, limit: limit})
		}
		value, err := pagination.NameBound(after)
		if err != nil {
			return nil, err
		}
		b := textBound{value: value, first: after == nil, id: id, limit: limit}
		if ascending {
			return list.textAsc(b)
		}
		return list.textDesc(b)
	}
	return pagination.Keyset(cursor, limit, filterHash, key, list.resolve, fetch)
}
