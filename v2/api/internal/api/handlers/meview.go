package handlers

import (
	"context"
	"errors"
	"fmt"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/oapi-codegen/nullable"
	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/auth"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
	"github.com/palemo/palemo/v2/api/internal/reviews"
)

func LoadMe(ctx context.Context, tx pgx.Tx, id auth.Identity) (gen.Me, error) {
	t, err := q.New(tx).GetTenant(ctx, id.Principal.TenantID)
	if errors.Is(err, pgx.ErrNoRows) {
		return gen.Me{}, apperr.ErrUnauthenticated
	}
	if err != nil {
		return gen.Me{}, fmt.Errorf("load tenant: %w", err)
	}
	me := MeFrom(id, t)
	me.ActiveDivisionId = nullable.NewNullNullable[uuid.UUID]()
	var active *uuid.UUID
	activeDivision, err := q.New(tx).ResolveActiveDivision(ctx, q.ResolveActiveDivisionParams{
		TenantID: id.Principal.TenantID, UserID: id.Principal.UserID, SeesAllDivisions: id.Principal.SeesAllDivisions(),
	})
	switch {
	case err == nil:
		me.ActiveDivisionId = nullable.NewNullableWithValue(activeDivision)
		active = &activeDivision
	case !errors.Is(err, pgx.ErrNoRows):
		return gen.Me{}, fmt.Errorf("resolve active division: %w", err)
	}
	n, err := reviews.PendingCount(ctx, tx, id.Principal, active)
	if err != nil {
		return gen.Me{}, err
	}
	me.PendingReviewsCount = intconv.SaturateInt32(n)
	if n > 0 {
		me.Permissions.ReviewTasks = true
	}
	if !me.Permissions.ReviewTasks {
		isDesignatedReviewer, err := q.New(tx).UserHasReviewerRole(ctx, q.UserHasReviewerRoleParams{
			TenantID: id.Principal.TenantID, UserID: id.Principal.UserID,
		})
		if err != nil {
			return gen.Me{}, fmt.Errorf("load reviewer role: %w", err)
		}
		me.Permissions.ReviewTasks = isDesignatedReviewer
	}
	return me, nil
}

func MeFrom(id auth.Identity, t q.GetTenantRow) gen.Me {
	p := id.Principal
	g := authz.Global(p)
	return gen.Me{
		User: gen.MeUser{Id: p.UserID, Name: id.Name, Email: openapi_types.Email(id.Email)},
		Tenant: gen.Tenant{Id: t.ID, Name: t.Name, Timezone: t.Timezone,
			AuditRetentionDays: t.AuditRetentionDays, Version: t.Version},
		TenantRole:  tenantRoleOut((*string)(&p.TenantRole)),
		Memberships: membershipsOut(p.Memberships),
		Locale:      gen.Locale(id.ResolvedLocale()),
		LocalePreference: func() nullable.Nullable[gen.Locale] {
			if id.LocaleFollowBrowser {
				return nullable.NewNullNullable[gen.Locale]()
			}
			return nullable.NewNullableWithValue(gen.Locale(id.Locale))
		}(),
		Theme: gen.ThemeMode(id.Theme),
		Permissions: gen.MePermissions{
			ManageOrganization: g.ManageOrganization,
			ManageUsers:        g.ManageUsers,
			ManageObjectives:   g.ManageObjectives,
			CreateProjects:     g.CreateProjects,
			ReviewTasks:        g.ReviewTasks,
			ViewAllDivisions:   g.ViewAllDivisions,
			ViewAudit:          g.ViewAudit,
			ManageTenant:       g.ManageTenant,
			CreateTasks:        g.CreateTasks,
			CreateKnowledge:    g.CreateKnowledge,
			ViewDashboard:      g.ViewDashboard,
			ManagePlatform:     g.ManagePlatform,
		},
		PlatformAdmin:    p.PlatformAdmin,
		IdentityProvider: identityProvider(id.Provider),
		EcopaProfileUrl:  nullable.NewNullNullable[string](),
		ActiveDivisionId: nullable.NewNullNullable[uuid.UUID](),
	}
}

func identityProvider(p auth.Provider) gen.IdentityProvider {
	if p == auth.ProviderEcopa {
		return gen.Ecopa
	}
	return gen.Dev
}

func (d *Deps) Me(ctx context.Context, tx pgx.Tx, id auth.Identity) (gen.Me, error) {
	me, err := LoadMe(ctx, tx, id)
	if err != nil {
		return gen.Me{}, err
	}
	if d.EcopaProfileURL != nil {
		if u, ok := d.EcopaProfileURL(ctx); ok {
			me.EcopaProfileUrl = nullable.NewNullableWithValue(u)
		}
	}
	return me, nil
}
