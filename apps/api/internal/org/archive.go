package org

import (
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/audit"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
)

const CodeDivisionNotArchived = "division_not_archived"

var errDivisionNotArchived = apperr.New(apperr.ErrConflict, CodeDivisionNotArchived,
	"This division is not archived.")

func (s *Service) ArchiveDivision(ctx context.Context, id uuid.UUID, version int32, archive bool) (Division, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Division{}, err
	}
	if err := s.requireOnDivision(ctx, p, authz.ActionDivisionArchive, authz.Resource{DivisionID: id}); err != nil {
		return Division{}, err
	}
	var d Division
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		divisionLockBlockingGuardedWrites, err := qq.LockDivision(ctx, q.LockDivisionParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := CheckVersion(version, divisionLockBlockingGuardedWrites.Version); err != nil {
			return err
		}
		if archive == divisionLockBlockingGuardedWrites.ArchivedAt.Valid {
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
			Before: audit.Fields{"archived_at": auditTime(divisionLockBlockingGuardedWrites.ArchivedAt), "version": divisionLockBlockingGuardedWrites.Version},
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

func HoldMembership(ctx context.Context, qq *q.Queries, tenantID, divisionID uuid.UUID) error {
	_, err := qq.GuardDivisions(ctx, q.GuardDivisionsParams{TenantID: tenantID, DivisionIds: []uuid.UUID{divisionID}, TeamIds: []uuid.UUID{}})
	return err
}
