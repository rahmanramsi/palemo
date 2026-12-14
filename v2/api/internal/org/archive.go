package org

import (
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

// Division archive (migration 000034). An archived division keeps all its
// data; it is hidden by default from lists and aggregates across divisions
// (SQL predicates on divisions.archived_at) and every division write action
// on it is refused with 409 division_archived: early by authz.Decide (from
// Principal.ArchivedDivisionIDs) and authoritatively by RequireActiveDivisions
// inside the mutation transaction (handlers.Deps.InTx).

// CodeDivisionNotArchived (409): unarchive of an active division.
const CodeDivisionNotArchived = "division_not_archived"

var errDivisionNotArchived = apperr.New(apperr.ErrConflict, CodeDivisionNotArchived,
	"This division is not archived.")

// ArchiveDivision archives (archive true) or restores (false) a division:
// admin (authz), If-Match on the division, version + 1, one audit event
// (division.archive / division.unarchive) with archived_at and version
// before/after. Nothing inside the division changes. Already in the
// requested state → 409 division_archived / division_not_archived.
func (s *Service) ArchiveDivision(ctx context.Context, id uuid.UUID, version int32, archive bool) (Division, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Division{}, err
	}
	if err := authz.Require(ctx, authz.ActionDivisionArchive, authz.Resource{DivisionID: id}); err != nil {
		return Division{}, err
	}
	var d Division
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		// FOR UPDATE: waits for in-flight guarded mutations (FOR KEY SHARE,
		// GuardDivisions) of this division and blocks new ones until commit.
		lock, err := qq.LockDivision(ctx, q.LockDivisionParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := CheckVersion(version, lock.Version); err != nil {
			return err
		}
		if archive == lock.ArchivedAt.Valid {
			if archive {
				return authz.ErrDivisionArchived("")
			}
			return errDivisionNotArchived
		}
		r, err := qq.SetDivisionArchived(ctx, q.SetDivisionArchivedParams{TenantID: p.TenantID, ID: id, Archive: archive})
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.ErrNotFound
		}
		if err != nil {
			return err
		}
		x, err := supervisorsOf(ctx, qq, p.TenantID, []uuid.UUID{id}, s.currentYear(ctx, p))
		if err != nil {
			return err
		}
		d = divisionFrom(divisionRow(r), x)
		action := "division.archive"
		if !archive {
			action = "division.unarchive"
		}
		return audit.Record(ctx, tx, audit.Event{
			Action: action, EntityType: audit.EntityDivision, EntityID: id,
			Before: audit.Fields{"archived_at": auditTime(lock.ArchivedAt), "version": lock.Version},
			After:  audit.Fields{"archived_at": auditTime(r.ArchivedAt), "version": r.Version},
		})
	})
	return d, err
}

func auditTime(t pgtype.Timestamptz) any {
	if !t.Valid {
		return nil
	}
	return t.Time.UTC().Format(time.RFC3339Nano)
}

// RequireActiveDivisions is the authoritative archive guard inside a
// mutation transaction: it locks (FOR KEY SHARE) the divisions in
// divisionIDs and the divisions of teamIDs, and returns 409
// division_archived naming the first archived one. Unknown ids are ignored
// (the mutation reports them itself). One query.
func RequireActiveDivisions(ctx context.Context, tx pgx.Tx, tenantID uuid.UUID, divisionIDs, teamIDs []uuid.UUID) error {
	if len(divisionIDs) == 0 && len(teamIDs) == 0 {
		return nil
	}
	if divisionIDs == nil {
		divisionIDs = []uuid.UUID{}
	}
	if teamIDs == nil {
		teamIDs = []uuid.UUID{}
	}
	rows, err := q.New(tx).GuardDivisions(ctx, q.GuardDivisionsParams{TenantID: tenantID, DivisionIds: divisionIDs, TeamIds: teamIDs})
	if err != nil {
		return err
	}
	for _, r := range rows {
		if r.ArchivedAt.Valid {
			return authz.ErrDivisionArchived(r.Name)
		}
	}
	return nil
}
