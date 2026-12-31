package reviews

import (
	"context"
	"fmt"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/org"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/pagination"
)

const (
	QueuePending = "pending"
	QueueDecided = "decided"
)

var (
	negInfTS = pgtype.Timestamptz{InfinityModifier: pgtype.NegativeInfinity, Valid: true}
	posInfTS = pgtype.Timestamptz{InfinityModifier: pgtype.Infinity, Valid: true}
)

func tsKey(t pgtype.Timestamptz) string { return t.Time.UTC().Format(time.RFC3339Nano) }

func parseTSKey(after []string) (pgtype.Timestamptz, error) {
	if len(after) != 1 {
		return pgtype.Timestamptz{}, pagination.ErrInvalidCursor
	}
	t, err := time.Parse(time.RFC3339Nano, after[0])
	if err != nil {
		return pgtype.Timestamptz{}, pagination.ErrInvalidCursor
	}
	return pgtype.Timestamptz{Time: t, Valid: true}, nil
}

func (s *Service) ListMine(ctx context.Context, divisionID uuid.UUID, status string, lq org.ListQuery) (pagination.Page[Review], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[Review]{}, err
	}
	sc, err := authz.DivisionScope(ctx, divisionID)
	if err != nil {
		return pagination.Page[Review]{}, err
	}
	if err := authz.Require(ctx, authz.ActionMyReviews, authz.Resource{DivisionID: sc.DivisionID}); err != nil {
		return pagination.Page[Review]{}, err
	}
	if status == "" {
		status = QueuePending
	}
	var out pagination.Page[Review]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		live, err := qq.RefDivisions(ctx, q.RefDivisionsParams{TenantID: p.TenantID, Ids: []uuid.UUID{sc.DivisionID}})
		if err != nil {
			return err
		}
		if len(live) == 0 {
			return apperr.ErrNotFound
		}
		var page pagination.Page[ctxRow]
		if status == QueueDecided {
			page, err = s.decided(ctx, qq, p, sc.DivisionID, lq)
		} else {
			page, err = s.pending(ctx, qq, p, sc.DivisionID, lq)
		}
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, s.detailFrom)
		if err := markUnread(ctx, qq, p, out.Items); err != nil {
			return err
		}
		return attachTaskAssignees(ctx, qq, p.TenantID, out.Items)
	})
	return out, err
}

func markUnread(ctx context.Context, qq *q.Queries, p authz.Principal, rs []Review) error {
	ids := []uuid.UUID{}
	for _, r := range rs {
		if r.Status == StatusPending {
			ids = append(ids, r.ID)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	unread, err := qq.UnreadReviewRequestIDs(ctx, q.UnreadReviewRequestIDsParams{TenantID: p.TenantID, ViewerID: p.UserID, ReviewIds: ids})
	if err != nil {
		return err
	}
	for i := range rs {
		rs[i].Unread = slices.Contains(unread, rs[i].ID)
	}
	return nil
}

func convRows[A any](in []A, f func(A) ctxRow) []ctxRow {
	out := make([]ctxRow, 0, len(in))
	for _, a := range in {
		out = append(out, f(a))
	}
	return out
}

func (s *Service) pending(ctx context.Context, qq *q.Queries, p authz.Principal, divisionID uuid.UUID, lq org.ListQuery) (pagination.Page[ctxRow], error) {
	supervises, rolePool := queueScope(p, divisionID)
	fh := pagination.FilterHash("my_reviews:submitted_at_id", pagination.Filters{"status": QueuePending})
	key := func(r ctxRow) ([]string, uuid.UUID) { return []string{tsKey(r.SubmittedAt)}, r.ID }
	fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]ctxRow, error) {
		at := negInfTS
		if after != nil {
			var err error
			if at, err = parseTSKey(after); err != nil {
				return nil, err
			}
		}
		if !backward {
			rs, err := qq.ListPendingReviews(ctx, q.ListPendingReviewsParams{TenantID: p.TenantID, UserID: p.UserID,
				BoundaryAt: at, BoundaryID: id, DivisionID: divisionID, Supervises: supervises, RolePool: rolePool, RowLimit: limit})
			return convRows(rs, func(r q.ListPendingReviewsRow) ctxRow { return ctxRow(r) }), err
		}
		rs, err := qq.ListPendingReviewsBefore(ctx, q.ListPendingReviewsBeforeParams{TenantID: p.TenantID, UserID: p.UserID,
			BoundaryAt: at, BoundaryID: id, DivisionID: divisionID, Supervises: supervises, RolePool: rolePool, RowLimit: limit})
		return convRows(rs, func(r q.ListPendingReviewsBeforeRow) ctxRow { return ctxRow(r) }), err
	}
	return pagination.Keyset(lq.Cursor, lq.Limit, fh, key, nil, fetch)
}

func (s *Service) decided(ctx context.Context, qq *q.Queries, p authz.Principal, divisionID uuid.UUID, lq org.ListQuery) (pagination.Page[ctxRow], error) {
	fh := pagination.FilterHash("my_reviews:decided_at_desc_id_desc", pagination.Filters{"status": QueueDecided})
	key := func(r ctxRow) ([]string, uuid.UUID) { return []string{tsKey(r.DecidedAt)}, r.ID }
	fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]ctxRow, error) {
		at := posInfTS
		if after != nil {
			var err error
			if at, err = parseTSKey(after); err != nil {
				return nil, err
			}
		}
		if !backward {
			rs, err := qq.ListDecidedReviews(ctx, q.ListDecidedReviewsParams{TenantID: p.TenantID, UserID: p.UserID,
				BoundaryAt: at, BoundaryID: id, DivisionID: divisionID, RowLimit: limit})
			return convRows(rs, func(r q.ListDecidedReviewsRow) ctxRow { return ctxRow(r) }), err
		}
		rs, err := qq.ListDecidedReviewsBefore(ctx, q.ListDecidedReviewsBeforeParams{TenantID: p.TenantID, UserID: p.UserID,
			BoundaryAt: at, BoundaryID: id, DivisionID: divisionID, RowLimit: limit})
		return convRows(rs, func(r q.ListDecidedReviewsBeforeRow) ctxRow { return ctxRow(r) }), err
	}
	return pagination.Keyset(lq.Cursor, lq.Limit, fh, key, nil, fetch)
}

func queueScope(p authz.Principal, divisionID uuid.UUID) (bool, string) {
	supervises := p.Supervises(divisionID)
	switch {
	case p.IsManager():
		return supervises, string(PoolManagers)
	case p.IsAdmin():
		return supervises, string(PoolAdmins)
	}
	return supervises, ""
}

const PendingCountCap = 100

func PendingCount(ctx context.Context, tx q.DBTX, p authz.Principal, activeDivisionID *uuid.UUID) (int, error) {
	if activeDivisionID == nil || !p.CanReadDivision(*activeDivisionID) {
		return 0, nil
	}
	supervises, rolePool := queueScope(p, *activeDivisionID)
	n, err := q.New(tx).CountPendingReviews(ctx, q.CountPendingReviewsParams{TenantID: p.TenantID, UserID: p.UserID,
		DivisionID: *activeDivisionID, Supervises: supervises, RolePool: rolePool, RowLimit: PendingCountCap})
	if err != nil {
		return 0, fmt.Errorf("count pending reviews: %w", err)
	}
	return int(n), nil
}
