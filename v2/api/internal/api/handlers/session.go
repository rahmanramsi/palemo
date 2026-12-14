package handlers

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/auth"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/config"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

// SessionHandlers implements login/logout and admin session revocation (core).
type SessionHandlers struct {
	*Deps
}

// DevLogin is compiled only with the devlogin build tag and enabled only
// when APP_ENV=development; otherwise 404 (auth.DevLogin). Rate limited per
// IP by the server (ratelimit.Login).
func (h *SessionHandlers) DevLogin(ctx context.Context, req gen.DevLoginRequestObject) (gen.DevLoginResponseObject, error) {
	r, ok := RequestFrom(ctx)
	if !ok || req.Body == nil {
		return nil, errors.New("dev login: request not available")
	}
	enabled := auth.DevLoginCompiled && h.Config != nil && h.Config.Env == config.EnvDevelopment
	id, cookie, err := h.Sessions.DevLogin(ctx, r, enabled, string(req.Body.Email))
	if err != nil {
		return nil, err
	}
	ctx = auth.WithIdentity(ctx, id)
	var me gen.Me
	if err := db.InTenantTx(ctx, h.Pool, id.Principal.TenantID, func(tx pgx.Tx) (err error) {
		me, err = h.Me(ctx, tx, id)
		return err
	}); err != nil {
		return nil, err
	}
	return gen.DevLogin200JSONResponse{Body: me, Headers: gen.DevLogin200ResponseHeaders{
		SetCookie: &cookie, XRequestId: reqctx.RequestID(ctx),
	}}, nil
}

// Logout revokes the current session (idempotent) and clears the cookie.
func (h *SessionHandlers) Logout(ctx context.Context, _ gen.LogoutRequestObject) (gen.LogoutResponseObject, error) {
	cookie, err := h.Sessions.Logout(ctx)
	if err != nil {
		return nil, err
	}
	return gen.Logout204Response{Headers: gen.Logout204ResponseHeaders{SetCookie: &cookie, ClearSiteData: clearSiteCache(), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// LogoutAll revokes every session of the caller (audited) and clears the cookie.
func (h *SessionHandlers) LogoutAll(ctx context.Context, _ gen.LogoutAllRequestObject) (gen.LogoutAllResponseObject, error) {
	id, ok := auth.IdentityFrom(ctx)
	if !ok {
		return nil, apperr.ErrUnauthenticated
	}
	err := h.InTx(ctx, func(tx pgx.Tx) error {
		n, err := auth.RevokeUserSessions(ctx, tx, id.Principal.TenantID, id.Principal.UserID)
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Event{
			Action: "user.logout_all", EntityType: audit.EntityUser, EntityID: id.Principal.UserID,
			After: audit.Fields{"sessions_revoked": n},
		})
	})
	if err != nil {
		return nil, err
	}
	cookie := h.Sessions.ClearCookie()
	return gen.LogoutAll204Response{Headers: gen.LogoutAll204ResponseHeaders{SetCookie: &cookie, ClearSiteData: clearSiteCache(), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// RevokeUserSessions signs a user out everywhere (admin; authorized by the
// server before this runs). Idempotent; audited in the same transaction.
func (h *SessionHandlers) RevokeUserSessions(ctx context.Context, req gen.RevokeUserSessionsRequestObject) (gen.RevokeUserSessionsResponseObject, error) {
	err := h.InTx(ctx, func(tx pgx.Tx) error {
		tenantID, _ := reqctx.TenantID(ctx)
		if _, err := q.New(tx).GetUser(ctx, q.GetUserParams{TenantID: tenantID, ID: req.UserId}); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return apperr.ErrNotFound
			}
			return fmt.Errorf("get user: %w", err)
		}
		n, err := auth.RevokeUserSessions(ctx, tx, tenantID, req.UserId)
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Event{
			Action: "user.sessions_revoked", EntityType: audit.EntityUser, EntityID: req.UserId,
			After: audit.Fields{"sessions_revoked": n},
		})
	})
	if err != nil {
		return nil, err
	}
	return gen.RevokeUserSessions204Response{Headers: gen.RevokeUserSessions204ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// clearSiteCache is the Clear-Site-Data value of the sign-out responses: the
// browser drops its HTTP cache for the origin, incl. document pictures that
// getKnowledgeDocumentMedia lets it keep privately (max-age), so they cannot
// be reopened from the cache on a shared device after sign-out.
func clearSiteCache() *string {
	v := `"cache"`
	return &v
}
