package timetracking

import (
	"context"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

// MaxRange bounds from..to when both are given (openapi: 366 days).
const MaxRange = 366 * 24 * time.Hour

// ListFilter holds the listMyTimeEntries filters (nil = absent).
type ListFilter struct {
	TaskID *uuid.UUID
	From   *time.Time // inclusive, on started_at
	To     *time.Time // exclusive
}

var (
	negInf = pgtype.Timestamptz{InfinityModifier: pgtype.NegativeInfinity, Valid: true}
	posInf = pgtype.Timestamptz{InfinityModifier: pgtype.Infinity, Valid: true}
)

func bound(t *time.Time, def pgtype.Timestamptz) pgtype.Timestamptz {
	if t == nil {
		return def
	}
	return pgtype.Timestamptz{Time: *t, Valid: true}
}

func timeKey(t *time.Time) string {
	if t == nil {
		return ""
	}
	return t.UTC().Format(time.RFC3339Nano)
}

// tighten narrows the plain [from, to) range to the keyset cursor so the
// index scan starts at the cursor, not at the range bound (otherwise every
// next page re-walks all rows above the cursor, like OFFSET). Forward
// ((t, id) < (at, id')): t <= at, so to = min(to, at + 1µs). Backward
// ((t, id) > (at, id')): from = max(from, at). Postgres stores µs.
func tighten(from, to, at pgtype.Timestamptz, backward bool) (pgtype.Timestamptz, pgtype.Timestamptz) {
	if at.InfinityModifier != pgtype.Finite || !at.Valid {
		return from, to
	}
	if backward {
		if from.InfinityModifier == pgtype.NegativeInfinity || (from.InfinityModifier == pgtype.Finite && from.Time.Before(at.Time)) {
			from = at
		}
		return from, to
	}
	up := pgtype.Timestamptz{Time: at.Time.Add(time.Microsecond), Valid: true}
	if to.InfinityModifier == pgtype.Infinity || (to.InfinityModifier == pgtype.Finite && up.Time.Before(to.Time)) {
		to = up
	}
	return from, to
}

// List lists the caller's entries, newest first (started_at DESC, id DESC),
// keyset-paginated on the per-user indexes. A stale running entry is
// auto-closed first.
func (s *Service) List(ctx context.Context, f ListFilter, cursor *string, limit int) (pagination.Page[Entry], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[Entry]{}, err
	}
	if err := authz.Require(ctx, authz.ActionTimeSelf, authz.Resource{}); err != nil {
		return pagination.Page[Entry]{}, err
	}
	task := ""
	if f.TaskID != nil {
		task = f.TaskID.String()
	}
	fh := pagination.FilterHash("my_time_entries:started_desc_id", pagination.Filters{
		"task_id": task, "from": timeKey(f.From), "to": timeKey(f.To)})
	from, to := bound(f.From, negInf), bound(f.To, posInf)
	var out pagination.Page[Entry]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if _, err := autoClose(ctx, tx, qq, p); err != nil {
			return err
		}
		key := func(r entryRow) ([]string, uuid.UUID) {
			return []string{r.StartedAt.Time.UTC().Format(time.RFC3339Nano)}, r.ID
		}
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]entryRow, error) {
			at := posInf
			if after != nil {
				if len(after) != 1 {
					return nil, pagination.ErrInvalidCursor
				}
				t, err := time.Parse(time.RFC3339Nano, after[0])
				if err != nil {
					return nil, pagination.ErrInvalidCursor
				}
				at = pgtype.Timestamptz{Time: t, Valid: true}
			}
			from, to := tighten(from, to, at, backward)
			switch {
			case f.TaskID == nil && !backward:
				return qq.TimeListMine(ctx, q.TimeListMineParams{TenantID: p.TenantID, UserID: p.UserID,
					FromAt: from, ToAt: to, AfterAt: at, AfterID: id, RowLimit: limit})
			case f.TaskID == nil:
				rs, err := qq.TimeListMineBefore(ctx, q.TimeListMineBeforeParams{TenantID: p.TenantID, UserID: p.UserID,
					FromAt: from, ToAt: to, BeforeAt: at, BeforeID: id, RowLimit: limit})
				return conv(rs, func(r q.TimeListMineBeforeRow) entryRow { return entryRow(r) }), err
			case !backward:
				rs, err := qq.TimeListMineByTask(ctx, q.TimeListMineByTaskParams{TenantID: p.TenantID, UserID: p.UserID,
					TaskID: *f.TaskID, FromAt: from, ToAt: to, AfterAt: at, AfterID: id, RowLimit: limit})
				return conv(rs, func(r q.TimeListMineByTaskRow) entryRow { return entryRow(r) }), err
			default:
				rs, err := qq.TimeListMineByTaskBefore(ctx, q.TimeListMineByTaskBeforeParams{TenantID: p.TenantID, UserID: p.UserID,
					TaskID: *f.TaskID, FromAt: from, ToAt: to, BeforeAt: at, BeforeID: id, RowLimit: limit})
				return conv(rs, func(r q.TimeListMineByTaskBeforeRow) entryRow { return entryRow(r) }), err
			}
		}
		page, err := pagination.Keyset(cursor, limit, fh, key, nil, fetch)
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, entryFrom)
		return nil
	})
	return out, err
}

func conv[A, B any](in []A, f func(A) B) []B {
	out := make([]B, 0, len(in))
	for _, a := range in {
		out = append(out, f(a))
	}
	return out
}
