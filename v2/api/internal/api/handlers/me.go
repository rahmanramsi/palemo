package handlers

import (
	"context"
	"errors"
	"fmt"
	"uuid"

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

type MeHandlers struct {
	*Deps
}

const AuditActionPreferencesUpdated = "user.preferences_updated"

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
	var followBrowserLanguage pgtype.Bool
	if b := req.Body.Locale; b.IsSpecified() {
		if b.IsNull() {
			if !id.LocaleFollowBrowser {
				followBrowserLanguage = pgtype.Bool{Bool: true, Valid: true}
			}
		} else if l, _ := b.Get(); !l.Valid() {
			v.Add("locale", "not_allowed", "Locale must be one of: en, id.")
		} else if string(l) != id.Locale || id.LocaleFollowBrowser {
			locale = pgtype.Text{String: string(l), Valid: true}
			followBrowserLanguage = pgtype.Bool{Bool: false, Valid: true}
		}
	}
	if b := req.Body.Theme; b != nil {
		if !b.Valid() {
			v.Add("theme", "not_allowed", "Theme must be one of: light, dark, system.")
		} else if string(*b) != id.Theme {
			theme = pgtype.Text{String: string(*b), Valid: true}
		}
	}
	activeDivision := req.Body.ActiveDivisionId
	if activeDivision != nil && !id.Principal.CanReadDivision(*activeDivision) {
		v.Add("active_division_id", "not_found", "No division you can open has this id.")
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}

	var me gen.Me
	err := h.InTx(ctx, func(tx pgx.Tx) error {
		if activeDivision != nil {
			if err := setActiveDivision(ctx, tx, id, *activeDivision); err != nil {
				return err
			}
		}
		if locale.Valid || theme.Valid || followBrowserLanguage.Valid {
			row, err := q.New(tx).UpdateUserPreferences(ctx, q.UpdateUserPreferencesParams{
				Locale: locale, FollowBrowser: followBrowserLanguage, Theme: theme,
				TenantID: id.Principal.TenantID, ID: id.Principal.UserID,
			})
			if userGoneSinceSessionLoad := errors.Is(err, pgx.ErrNoRows); userGoneSinceSessionLoad {
				return apperr.ErrUnauthenticated
			}
			if err != nil {
				return fmt.Errorf("update preferences: %w", err)
			}
			if err := audit.Record(ctx, tx, audit.Event{
				Action:     AuditActionPreferencesUpdated,
				EntityType: audit.EntityUser,
				EntityID:   id.Principal.UserID,
				Before:     preferenceFields(localePref(id.Locale, id.LocaleFollowBrowser), id.Theme),
				After:      preferenceFields(localePref(row.Locale, row.LocaleFollowBrowser), row.Theme),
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

func localePref(locale string, followBrowser bool) any {
	if followBrowser {
		return nil
	}
	return locale
}

func preferenceFields(locale any, theme string) audit.Fields {
	return audit.Fields{"locale": locale, "theme": theme}
}

func setActiveDivision(ctx context.Context, tx pgx.Tx, id auth.Identity, divisionID uuid.UUID) error {
	qq := q.New(tx)
	ok, err := qq.DivisionSelectable(ctx, q.DivisionSelectableParams{TenantID: id.Principal.TenantID, ID: divisionID})
	if err != nil {
		return fmt.Errorf("check active division: %w", err)
	}
	if !ok {
		v := &apperr.ValidationError{}
		v.Add("active_division_id", "not_found", "No division you can open has this id.")
		return v
	}
	_, err = qq.UpdateUserPreferences(ctx, q.UpdateUserPreferencesParams{
		ActiveDivisionID: &divisionID, TenantID: id.Principal.TenantID, ID: id.Principal.UserID,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return apperr.ErrUnauthenticated
	}
	if err != nil {
		return fmt.Errorf("update active division: %w", err)
	}
	return nil
}
