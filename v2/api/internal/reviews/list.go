package reviews

import (
	"context"
	"fmt"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/org"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

// Queue statuses of listMyReviews.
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

// ListMine is the caller's review queue (J-V1, J-M3). pending: reviews the
// caller is currently eligible to decide (designated snapshot, supervisor of
// the division, manager/admin pool), never their own work, oldest
// submission first. decided: reviews the caller decided, newest first.
func (s *Service) ListMine(ctx context.Context, status string, lq org.ListQuery) (pagination.Page[Review], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[Review]{}, err
	}
	if err := authz.Require(ctx, authz.ActionMyReviews, authz.Resource{}); err != nil {
		return pagination.Page[Review]{}, err
	}
	if status == "" {
		status = QueuePending
	}
	var out pagination.Page[Review]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		var page pagination.Page[ctxRow]
		var err error
		if status == QueueDecided {
			page, err = s.decided(ctx, qq, p, lq)
		} else {
			page, err = s.pending(ctx, qq, p, lq)
		}
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, s.detailFrom)
		return nil
	})
	return out, err
}

func convRows[A any](in []A, f func(A) ctxRow) []ctxRow {
	out := make([]ctxRow, 0, len(in))
	for _, a := range in {
		out = append(out, f(a))
	}
	return out
}

func (s *Service) pending(ctx context.Context, qq *q.Queries, p authz.Principal, lq org.ListQuery) (pagination.Page[ctxRow], error) {
	divisions, rolePool := queueScope(p)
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
				BoundaryAt: at, BoundaryID: id, DivisionIds: divisions, RolePool: rolePool, RowLimit: limit})
			return convRows(rs, func(r q.ListPendingReviewsRow) ctxRow { return ctxRow(r) }), err
		}
		rs, err := qq.ListPendingReviewsBefore(ctx, q.ListPendingReviewsBeforeParams{TenantID: p.TenantID, UserID: p.UserID,
			BoundaryAt: at, BoundaryID: id, DivisionIds: divisions, RolePool: rolePool, RowLimit: limit})
		return convRows(rs, func(r q.ListPendingReviewsBeforeRow) ctxRow { return ctxRow(r) }), err
	}
	return pagination.Keyset(lq.Cursor, lq.Limit, fh, key, nil, fetch)
}

func (s *Service) decided(ctx context.Context, qq *q.Queries, p authz.Principal, lq org.ListQuery) (pagination.Page[ctxRow], error) {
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
				BoundaryAt: at, BoundaryID: id, RowLimit: limit})
			return convRows(rs, func(r q.ListDecidedReviewsRow) ctxRow { return ctxRow(r) }), err
		}
		rs, err := qq.ListDecidedReviewsBefore(ctx, q.ListDecidedReviewsBeforeParams{TenantID: p.TenantID, UserID: p.UserID,
			BoundaryAt: at, BoundaryID: id, RowLimit: limit})
		return convRows(rs, func(r q.ListDecidedReviewsBeforeRow) ctxRow { return ctxRow(r) }), err
	}
	return pagination.Keyset(lq.Cursor, lq.Limit, fh, key, nil, fetch)
}

// queueScope returns the pending-queue scope of p beyond designated reviews:
// the supervised divisions (supervisors only; never nil) and the role pool
// ("" for none). Shared by the queue list and PendingCount.
func queueScope(p authz.Principal) ([]uuid.UUID, string) {
	divisions := []uuid.UUID{}
	if p.Role == authz.RoleSupervisor {
		divisions = append(divisions, p.SupervisedDivisionIDs...)
	}
	switch p.Role {
	case authz.RoleManager:
		return divisions, string(PoolManagers)
	case authz.RoleAdmin:
		return divisions, string(PoolAdmins)
	}
	return divisions, ""
}

// PendingCountCap bounds Me.pending_reviews_count (the web shows "99+").
const PendingCountCap = 100

// PendingCount counts, up to PendingCountCap, the pending reviews p can decide
// now: the same branches as the pending queue (GET /me/reviews), so it matches
// the rows listed there and their can_decide. One bounded, index-backed query
// on the caller's transaction (tenant already set).
func PendingCount(ctx context.Context, tx q.DBTX, p authz.Principal) (int, error) {
	divisions, rolePool := queueScope(p)
	n, err := q.New(tx).CountPendingReviews(ctx, q.CountPendingReviewsParams{TenantID: p.TenantID, UserID: p.UserID,
		DivisionIds: divisions, RolePool: rolePool, RowLimit: PendingCountCap})
	if err != nil {
		return 0, fmt.Errorf("count pending reviews: %w", err)
	}
	return int(n), nil
}
