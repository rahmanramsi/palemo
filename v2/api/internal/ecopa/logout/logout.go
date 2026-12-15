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

const (
	StatusLoggedOut    = "logged_out"
	ErrInvalidRequest  = "invalid_request"
	ErrInvalidTokenMsg = "invalid_token"
)

const AuditAction = "session.revoked_by_idp"

const jtiRetentionAfterExpiry = 24 * time.Hour

const (
	maxLogoutJTILen    = 255
	maxLogoutIssuerLen = 2048
)

var ErrTransient = errors.New("logout: temporarily unavailable")

type Result struct {
	HTTPStatus int
	Status     string
	Error      string
	Replay     bool
	Revoked    int64
}

type Service struct {
	DB       db.Beginner
	Verifier oidcrp.LogoutVerifier
	Now      func() time.Time
}

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

func (s *Service) Logout(ctx context.Context, raw string) (Result, error) {
	if s.Verifier == nil {
		return Result{}, fmt.Errorf("%w: no verifier", ErrTransient)
	}
	c, err := s.Verifier.VerifyLogout(ctx, raw)
	switch {
	case errors.Is(err, oidcrp.ErrInvalidToken):
		return Result{HTTPStatus: http.StatusBadRequest, Error: ErrInvalidTokenMsg}, nil
	case err != nil:
		return Result{}, fmt.Errorf("%w: verify: %w", ErrTransient, err)
	}
	if c.JTI == "" || len(c.JTI) > maxLogoutJTILen || c.Issuer == "" || len(c.Issuer) > maxLogoutIssuerLen || (c.Subject == "" && c.SID == "") {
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
			Issuer: c.Issuer, Jti: c.JTI, ExpiresAt: pgtype.Timestamptz{Time: exp.Add(jtiRetentionAfterExpiry), Valid: true}})
		if errors.Is(err, pgx.ErrNoRows) {
			res.Replay = true
			return nil
		}
		if err != nil {
			return err
		}
		type tenantUser struct{ tenant, user uuid.UUID }
		revokedPerTenantUser := map[tenantUser]int64{}
		var order []tenantUser
		add := func(k tenantUser, n int64) {
			if _, ok := revokedPerTenantUser[k]; !ok {
				order = append(order, k)
			}
			revokedPerTenantUser[k] += n
		}
		if c.Subject != "" {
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
				add(tenantUser{r.TenantID, r.UserID}, n)
			}
		}
		if c.SID != "" {
			refs, err := auth.RevokeByOIDCSid(ctx, tx, c.SID)
			if err != nil {
				return err
			}
			for _, r := range refs {
				add(tenantUser{r.TenantID, r.UserID}, 1)
			}
		}
		for _, k := range order {
			n := revokedPerTenantUser[k]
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
