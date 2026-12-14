// Package logout handles POST /oidc/backchannel-logout (contract #08,
// ECOPA.md §8): the logout token is verified with oidcrp.LogoutVerifier,
// then in ONE transaction the (issuer, jti) pair is inserted for replay
// protection (ON CONFLICT DO NOTHING → replay answers 200 without effect),
// every session of `sub` is revoked in every tenant
// (auth_ecopa_user_refs_by_sub), sessions with the IdP `sid` are revoked
// too, and `session.revoked_by_idp` is audited per affected user in its
// tenant; open case-2 onboardings of `sub` are invalidated (AUTHN-1).
// Commit, then 200 {"status":"logged_out"}. Owner: ecopa-events.
package logout

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/auth"
	"github.com/palemo/palemo/v2/api/internal/ecopa/oidcrp"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

// Response bodies (OidcLogoutResult / OidcLogoutError).
const (
	StatusLoggedOut    = "logged_out"
	ErrInvalidRequest  = "invalid_request"
	ErrInvalidTokenMsg = "invalid_token"
)

// AuditAction is recorded per affected user (entity user, foundation decision 4).
const AuditAction = "session.revoked_by_idp"

// jtiRetention: the replay row is kept until exp + 1 day (ECOPA E9).
const jtiRetention = 24 * time.Hour

// ErrTransient marks failures the IdP should retry (answer 503).
var ErrTransient = errors.New("logout: temporarily unavailable")

// Result is the HTTP outcome of a valid-or-invalid token.
type Result struct {
	HTTPStatus int
	Status     string // "logged_out" on 200
	Error      string // invalid_token on 400
	Replay     bool
	Revoked    int64 // sessions revoked (logs only)
}

// Service processes logout tokens. Safe for concurrent use.
type Service struct {
	DB       db.Beginner // runtime pool (palemo_app)
	Verifier oidcrp.LogoutVerifier
	Now      func() time.Time
}

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

// Logout verifies raw and applies it. A returned error wraps ErrTransient
// (answer 503); otherwise Result is final.
func (s *Service) Logout(ctx context.Context, raw string) (Result, error) {
	if s.Verifier == nil {
		return Result{}, fmt.Errorf("%w: no verifier", ErrTransient)
	}
	c, err := s.Verifier.VerifyLogout(ctx, raw)
	switch {
	case errors.Is(err, oidcrp.ErrInvalidToken):
		return Result{HTTPStatus: http.StatusBadRequest, Error: ErrInvalidTokenMsg}, nil
	case err != nil:
		// JWKS/discovery unavailable, integration not configured, stub, DB read: retry.
		return Result{}, fmt.Errorf("%w: verify: %w", ErrTransient, err)
	}
	// Defence in depth on top of the verifier: jti and sub|sid are required.
	if c.JTI == "" || len(c.JTI) > 255 || c.Issuer == "" || len(c.Issuer) > 2048 || (c.Subject == "" && c.SID == "") {
		return Result{HTTPStatus: http.StatusBadRequest, Error: ErrInvalidTokenMsg}, nil
	}
	exp := c.ExpiresAt
	if exp.IsZero() || exp.Before(s.now()) {
		exp = s.now()
	}
	res := Result{HTTPStatus: http.StatusOK, Status: StatusLoggedOut}
	err = db.InTx(ctx, s.DB, func(tx pgx.Tx) error {
		qq := q.New(tx)
		_, err := qq.GlobalEcopaInsertLogoutToken(ctx, q.GlobalEcopaInsertLogoutTokenParams{
			Issuer: c.Issuer, Jti: c.JTI, ExpiresAt: pgtype.Timestamptz{Time: exp.Add(jtiRetention), Valid: true}})
		if errors.Is(err, pgx.ErrNoRows) {
			res.Replay = true // already applied: idempotent 200
			return nil
		}
		if err != nil {
			return err
		}
		// per (tenant, user): sessions revoked
		type key struct{ tenant, user uuid.UUID }
		counts := map[key]int64{}
		var order []key
		add := func(k key, n int64) {
			if _, ok := counts[k]; !ok {
				order = append(order, k)
			}
			counts[k] += n
		}
		if c.Subject != "" {
			// Open case-2 onboardings of the subject can no longer create a
			// workspace (AUTHN-1); the subject may have no users row yet.
			// Intentional fail-safe (ECOPA.md E20, §17 no. 29): every open
			// onboarding of the subject is closed, including a wizard in
			// progress on another device or app — an Ecopa logout can mean a
			// stolen session or a locked account, and a pending onboarding is
			// a credential to create a workspace. The user signs in again. A
			// sid-only token (no sub) closes none.
			n, err := qq.GlobalInvalidatePendingOnboardingsBySub(ctx, q.GlobalInvalidatePendingOnboardingsBySubParams{
				EcopaSub: c.Subject})
			if err != nil {
				return err
			}
			if n > 0 {
				if err := audit.RecordPlatform(ctx, tx, audit.PlatformEvent{
					Action: "ecopa.pending_onboarding_invalidated", ActorType: audit.PlatformActorSystem,
					After: audit.Fields{"ecopa_sub": c.Subject, "invalidated": n, "reason": "backchannel_logout"},
				}); err != nil {
					return err
				}
			}
			refs, err := qq.GlobalEcopaUserRefsBySub(ctx, c.Subject)
			if err != nil {
				return err
			}
			for _, r := range refs {
				n, err := auth.RevokeAllForUser(ctx, tx, r.TenantID, r.UserID)
				if err != nil {
					return err
				}
				add(key{r.TenantID, r.UserID}, n)
			}
		}
		if c.SID != "" {
			refs, err := auth.RevokeByOIDCSid(ctx, tx, c.SID)
			if err != nil {
				return err
			}
			for _, r := range refs {
				add(key{r.TenantID, r.UserID}, 1)
			}
		}
		for _, k := range order {
			n := counts[k]
			res.Revoked += n
			if n == 0 {
				continue
			}
			if err := qq.GlobalEcopaSetTenant(ctx, k.tenant.String()); err != nil {
				return err
			}
			tctx := reqctx.WithTenantID(ctx, k.tenant)
			if err := audit.Record(tctx, tx, audit.Event{Action: AuditAction, EntityType: audit.EntityUser,
				EntityID: k.user, System: true,
				After: audit.Fields{"revoked_sessions": n, "reason": "backchannel_logout"}}); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return Result{}, fmt.Errorf("%w: %w", ErrTransient, err)
	}
	return res, nil
}
