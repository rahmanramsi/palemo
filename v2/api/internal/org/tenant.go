package org

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

// GetTenant returns the caller's tenant (any authenticated user).
func (s *Service) GetTenant(ctx context.Context) (Tenant, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Tenant{}, err
	}
	if err := authz.Require(ctx, authz.ActionTenantRead, authz.Resource{}); err != nil {
		return Tenant{}, err
	}
	var t Tenant
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		row, err := q.New(tx).GetTenant(ctx, p.TenantID)
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.ErrUnauthenticated // the session's tenant vanished
		}
		if err != nil {
			return err
		}
		t = Tenant{ID: row.ID, Name: row.Name, Tone: row.Tone, TimeZone: row.Timezone, AuditRetentionDays: row.AuditRetentionDays, Version: row.Version}
		return nil
	})
	return t, err
}

// TenantPatch is a validated PATCH /tenant body (nil = unchanged).
type TenantPatch struct {
	Name     *string
	Tone     *string
	TimeZone *string // validated IANA name (tz.Valid)
	// AuditRetentionDays: 30–3650 (validated by the handler).
	AuditRetentionDays *int32
}

// UpdateTenant changes name/tone/timezone with If-Match (admin only; audited).
func (s *Service) UpdateTenant(ctx context.Context, version int32, in TenantPatch) (Tenant, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Tenant{}, err
	}
	if err := authz.Require(ctx, authz.ActionTenantUpdate, authz.Resource{}); err != nil {
		return Tenant{}, err
	}
	var t Tenant
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, err := qq.GetTenant(ctx, p.TenantID)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := CheckVersion(version, cur.Version); err != nil {
			return err
		}
		row, err := qq.UpdateTenant(ctx, q.UpdateTenantParams{
			Name: ptrText(in.Name), Tone: ptrText(in.Tone), AuditRetentionDays: ptrInt4(in.AuditRetentionDays),
			TenantID: p.TenantID, Version: version,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrVersionMismatch
		}
		if err != nil {
			return err
		}
		if in.TimeZone != nil && *in.TimeZone != row.Timezone {
			r2, err := qq.UpdateTenantTimezone(ctx, q.UpdateTenantTimezoneParams{Timezone: *in.TimeZone, TenantID: p.TenantID})
			if err != nil {
				return err
			}
			row = q.UpdateTenantRow(r2)
		}
		t = Tenant{ID: row.ID, Name: row.Name, Tone: row.Tone, TimeZone: row.Timezone, AuditRetentionDays: row.AuditRetentionDays, Version: row.Version}
		return audit.Record(ctx, tx, audit.Event{
			Action: "tenant.update", EntityType: audit.EntityTenant, EntityID: row.ID,
			Before: audit.Fields{"name": cur.Name, "tone": cur.Tone, "timezone": cur.Timezone,
				"audit_retention_days": cur.AuditRetentionDays, "version": cur.Version},
			After: audit.Fields{"name": row.Name, "tone": row.Tone, "timezone": row.Timezone,
				"audit_retention_days": row.AuditRetentionDays, "version": row.Version},
		})
	})
	return t, err
}

func ptrInt4(v *int32) pgtype.Int4 {
	if v == nil {
		return pgtype.Int4{}
	}
	return pgtype.Int4{Int32: *v, Valid: true}
}
