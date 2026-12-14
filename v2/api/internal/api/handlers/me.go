package handlers

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/auth"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

// MeHandlers implements /me (PLAN phase 1b): the caller's own session view
// and preferences. Authorization: any authenticated user (policy ResNone,
// decided before the handler); the subject is always the session's user.
type MeHandlers struct {
	*Deps
}

// AuditActionPreferencesUpdated is the audit action of PATCH /me.
const AuditActionPreferencesUpdated = "user.preferences_updated"

// GetMe returns the current user, tenant (with tone), role, preferences,
// display-only permission flags and division ids. Role, status and division
// assignments were loaded from the DB by the session middleware for this
// request (PLAN §2c), so the response reflects changes immediately.
func (h *MeHandlers) GetMe(ctx context.Context, _ gen.GetMeRequestObject) (gen.GetMeResponseObject, error) {
	id, ok := auth.IdentityFrom(ctx)
	if !ok {
		return nil, apperr.ErrUnauthenticated
	}
	var me gen.Me
	if err := h.InTx(ctx, func(tx pgx.Tx) (err error) {
		me, err = h.Me(ctx, tx, id)
		return err
	}); err != nil {
		return nil, err
	}
	return gen.GetMe200JSONResponse{Body: me, Headers: gen.GetMe200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// UpdateMe changes the caller's own locale and/or theme. Omitted fields are
// unchanged; an empty object (or values equal to the current ones) is a
// no-op that writes nothing and records no audit event. The tone is a tenant
// setting and is not accepted here (unknown members are rejected by the
// decoder → 422).
func (h *MeHandlers) UpdateMe(ctx context.Context, req gen.UpdateMeRequestObject) (gen.UpdateMeResponseObject, error) {
	id, ok := auth.IdentityFrom(ctx)
	if !ok {
		return nil, apperr.ErrUnauthenticated
	}
	if req.Body == nil {
		return nil, apperr.New(apperr.ErrBadRequest, httpx.CodeMalformedJSON, "Request body is required.")
	}
	var v apperr.ValidationError
	var locale, theme pgtype.Text
	var follow pgtype.Bool
	if b := req.Body.Locale; b.IsSpecified() {
		if b.IsNull() {
			// Clear the explicit choice: follow the browser language.
			if !id.LocaleFollowBrowser {
				follow = pgtype.Bool{Bool: true, Valid: true}
			}
		} else if l, _ := b.Get(); !l.Valid() {
			v.Add("locale", "not_allowed", "Locale must be one of: en, id.")
		} else if string(l) != id.Locale || id.LocaleFollowBrowser {
			locale = pgtype.Text{String: string(l), Valid: true}
			follow = pgtype.Bool{Bool: false, Valid: true}
		}
	}
	if b := req.Body.Theme; b != nil {
		if !b.Valid() {
			v.Add("theme", "not_allowed", "Theme must be one of: light, dark, system.")
		} else if string(*b) != id.Theme {
			theme = pgtype.Text{String: string(*b), Valid: true}
		}
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}

	var me gen.Me
	err := h.InTx(ctx, func(tx pgx.Tx) error {
		if locale.Valid || theme.Valid || follow.Valid {
			row, err := q.New(tx).UpdateUserPreferences(ctx, q.UpdateUserPreferencesParams{
				Locale: locale, FollowBrowser: follow, Theme: theme,
				TenantID: id.Principal.TenantID, ID: id.Principal.UserID,
			})
			if errors.Is(err, pgx.ErrNoRows) {
				return apperr.ErrUnauthenticated // user vanished after the session load
			}
			if err != nil {
				return fmt.Errorf("update preferences: %w", err)
			}
			if err := audit.Record(ctx, tx, audit.Event{
				Action:     AuditActionPreferencesUpdated,
				EntityType: audit.EntityUser,
				EntityID:   id.Principal.UserID,
				// locale = the explicit choice (Me.locale_preference); null = follow the browser.
				Before: audit.Fields{"locale": localePref(id.Locale, id.LocaleFollowBrowser), "theme": id.Theme},
				After:  audit.Fields{"locale": localePref(row.Locale, row.LocaleFollowBrowser), "theme": row.Theme},
			}); err != nil {
				return err
			}
			id.Locale, id.LocaleFollowBrowser, id.Theme = row.Locale, row.LocaleFollowBrowser, row.Theme
		}
		var err error
		me, err = h.Me(ctx, tx, id)
		return err
	})
	if err != nil {
		return nil, err
	}
	return gen.UpdateMe200JSONResponse{Body: me, Headers: gen.UpdateMe200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// localePref is Me.locale_preference: nil when following the browser.
func localePref(locale string, followBrowser bool) any {
	if followBrowser {
		return nil
	}
	return locale
}
