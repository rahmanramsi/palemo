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
	"github.com/palemo/palemo/v2/api/internal/reviews"
)

// LoadMe builds the Me resource for id (principal and profile come from the
// per-request DB load; the tenant row, the capped pending-review count and,
// when neither the role rule nor the count grants review_tasks, the
// designated-reviewer EXISTS are read here, in tx).
func LoadMe(ctx context.Context, tx pgx.Tx, id auth.Identity) (gen.Me, error) {
	t, err := q.New(tx).GetTenant(ctx, id.Principal.TenantID)
	if errors.Is(err, pgx.ErrNoRows) {
		return gen.Me{}, apperr.ErrUnauthenticated
	}
	if err != nil {
		return gen.Me{}, fmt.Errorf("load tenant: %w", err)
	}
	me := MeFrom(id, t)
	// pending_reviews_count (K-UX10): one capped, index-backed count with the
	// queue's rules; a non-zero count also proves a review queue.
	n, err := reviews.PendingCount(ctx, tx, id.Principal)
	if err != nil {
		return gen.Me{}, err
	}
	me.PendingReviewsCount = int32(n) //nolint:gosec // capped at reviews.PendingCountCap
	if n > 0 {
		me.Permissions.ReviewTasks = true
	}
	if !me.Permissions.ReviewTasks {
		// A designated reviewer (any role) has a review queue too (AUTHZ-3):
		// one EXISTS, only on the Me endpoints and only when the role rule
		// alone is false.
		has, err := q.New(tx).UserHasReviewerRole(ctx, q.UserHasReviewerRoleParams{
			TenantID: id.Principal.TenantID, UserID: id.Principal.UserID,
		})
		if err != nil {
			return gen.Me{}, fmt.Errorf("load reviewer role: %w", err)
		}
		me.Permissions.ReviewTasks = has
	}
	return me, nil
}

// MeFrom maps an identity and its tenant row to gen.Me. Permission flags
// are display hints derived from authz.Decide (never trusted by the server).
func MeFrom(id auth.Identity, t q.GetTenantRow) gen.Me {
	p := id.Principal
	g := authz.Global(p)
	return gen.Me{
		User: gen.MeUser{Id: p.UserID, Name: id.Name, Email: openapi_types.Email(id.Email)},
		Tenant: gen.Tenant{Id: t.ID, Name: t.Name, Tone: gen.Tone(t.Tone), Timezone: t.Timezone,
			AuditRetentionDays: t.AuditRetentionDays, Version: t.Version},
		Role:   gen.Role(p.Role),
		Locale: gen.Locale(id.ResolvedLocale()),
		LocalePreference: func() nullable.Nullable[gen.Locale] {
			if id.LocaleFollowBrowser {
				return nullable.NewNullNullable[gen.Locale]()
			}
			return nullable.NewNullableWithValue(gen.Locale(id.Locale))
		}(),
		Theme: gen.ThemeMode(id.Theme),
		Tone:  gen.Tone(t.Tone),
		Permissions: gen.MePermissions{
			ManageOrganization:  g.ManageOrganization,
			ManageUsers:         g.ManageUsers,
			ManageObjectives:    g.ManageObjectives,
			CreateProjects:      g.CreateProjects,
			ReviewTasks:         g.ReviewTasks,
			ViewAllDivisions:    g.ViewAllDivisions,
			ViewAudit:           g.ViewAudit,
			ManageTemplates:     g.ManageTemplates,
			ManageTenant:        g.ManageTenant,
			CreateTasks:         g.CreateTasks,
			CreateKnowledge:     g.CreateKnowledge,
			ViewDashboard:       g.ViewDashboard,
			ManagePlatform:      g.ManagePlatform,
			SuggestProjectTypes: g.SuggestProjectTypes,
		},
		PlatformAdmin:         p.PlatformAdmin,
		IdentityProvider:      identityProvider(id.Provider),
		EcopaProfileUrl:       nullable.NewNullNullable[string](),
		SupervisedDivisionIds: nonNil(activeDivisions(p, p.SupervisedDivisionIDs)),
		MemberDivisionIds:     nonNil(activeDivisions(p, p.MemberDivisionIDs)),
	}
}

// activeDivisions leaves archived divisions (000034) out of ids (a set
// already loaded with the principal; no query). The principal keeps them:
// members still read their archived division when they open it.
func activeDivisions(p authz.Principal, ids []uuid.UUID) []uuid.UUID {
	if len(p.ArchivedDivisionIDs) == 0 {
		return ids
	}
	out := make([]uuid.UUID, 0, len(ids))
	for _, id := range ids {
		if !p.DivisionArchived(id) {
			out = append(out, id)
		}
	}
	return out
}

func identityProvider(p auth.Provider) gen.IdentityProvider {
	if p == auth.ProviderEcopa {
		return gen.Ecopa
	}
	return gen.Dev
}

// Me is LoadMe plus the Ecopa profile link (Deps.EcopaProfileURL, wired by
// main from the Ecopa integration config; null when unset or integration off).
// Every handler returning gen.Me uses it.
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

func nonNil(ids []uuid.UUID) []uuid.UUID {
	if ids == nil {
		return []uuid.UUID{}
	}
	if len(ids) > 100 { // contract maxItems
		return ids[:100]
	}
	return ids
}
