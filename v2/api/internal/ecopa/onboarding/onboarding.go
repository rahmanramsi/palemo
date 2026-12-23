package onboarding

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/auth"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/ecopa/oidcrp"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/cookies"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

const (
	CodeWorkspaceNotReady = "workspace_not_ready"
	CodeAccountDisabled   = "account_disabled"
	CodeAppAccessRevoked  = "app_access_revoked"
)

const (
	LoginErrorNoOrganization    = "ecopa_no_organization"
	LoginErrorTokenInvalid      = "ecopa_token_invalid" //nolint:gosec
	LoginErrorWorkspaceNotReady = "workspace_not_ready"
	LoginErrorAccountDisabled   = "account_disabled"
	LoginErrorAppAccessRevoked  = "app_access_revoked"
)

const (
	OnboardingCookie = cookies.OnboardingName
	pendingTTL       = 15 * time.Minute
	tokenBytes       = 32
)

type Service struct {
	Pool     *pgxpool.Pool
	Sessions *auth.Service
	Now      func() time.Time
}

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

type Kind int

const (
	KindSession Kind = iota + 1
	KindWizard
	KindRejected
)

type Result struct {
	Kind       Kind
	LoginError string
	SetCookie  string
	TenantID   uuid.UUID
	UserID     uuid.UUID
}

type identity struct {
	Sub, OrgID, OrgName, Email, Name string
	PlatformAdmin                    bool
}

func normalize(c oidcrp.IDClaims) (identity, string) {
	if c.Organization == nil {
		return identity{}, LoginErrorNoOrganization
	}
	email := strings.ToLower(strings.TrimSpace(c.Email))
	if n := utf8.RuneCountInString(email); n < 3 || n > 254 || strings.Index(email, "@") < 1 || !utf8.ValidString(email) ||
		strings.ContainsAny(email, " \t\r\n") {
		return identity{}, LoginErrorTokenInvalid
	}
	name := truncate(strings.TrimSpace(c.Name), 200)
	if name == "" {
		name = truncate(email[:strings.Index(email, "@")], 200)
	}
	orgName := truncate(strings.TrimSpace(c.Organization.Name), 255)
	if orgName == "" {
		orgName = c.Organization.ID
	}
	return identity{
		Sub: c.Subject, OrgID: c.Organization.ID, OrgName: orgName, Email: email, Name: name,
		PlatformAdmin: c.PlatformAdmin,
	}, ""
}

func truncate(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return strings.TrimSpace(string([]rune(s)[:n]))
}

func InitialRole(platformAdmin bool) pgtype.Text {
	if platformAdmin {
		return pgtype.Text{String: string(authz.TenantRoleAdmin), Valid: true}
	}
	return pgtype.Text{}
}

type errRejected struct{ code string }

func (e errRejected) Error() string { return "onboarding: rejected: " + e.code }

func (s *Service) Login(ctx context.Context, r *http.Request, c oidcrp.IDClaims) (Result, error) {
	id, loginErr := normalize(c)
	if loginErr != "" {
		return Result{Kind: KindRejected, LoginError: loginErr}, nil
	}
	tenantID, err := q.New(s.Pool).GlobalTenantIDByEcopaOrg(ctx, id.OrgID)
	if err != nil {
		return Result{}, fmt.Errorf("onboarding: tenant lookup: %w", err)
	}
	if tenantID != uuid.Nil() {
		var res Result
		err := db.InTenantTx(ctx, s.Pool, tenantID, func(tx pgx.Tx) error {
			userID, err := upsertLinkedUser(ctx, tx, tenantID, id)
			if err != nil {
				return err
			}
			cookie, err := s.Sessions.CreateSession(ctx, tx, r, auth.LoginParams{
				TenantID: tenantID, UserID: userID, Provider: auth.ProviderEcopa, OIDCSid: c.SID,
			})
			if err != nil {
				return err
			}
			res = Result{Kind: KindSession, SetCookie: cookie, TenantID: tenantID, UserID: userID}
			return nil
		})
		if rej, ok := errors.AsType[errRejected](err); ok {
			return Result{Kind: KindRejected, LoginError: rej.code}, nil
		}
		return res, err
	}
	if c.AppRole != "admin" {
		return Result{Kind: KindRejected, LoginError: LoginErrorWorkspaceNotReady}, nil
	}
	tok, hash, err := newToken()
	if err != nil {
		return Result{}, err
	}
	now := s.now()
	err = q.New(s.Pool).GlobalInsertPendingOnboarding(ctx, q.GlobalInsertPendingOnboardingParams{
		TokenHash: hash, EcopaSub: id.Sub, EcopaOrganizationID: id.OrgID, OrganizationName: id.OrgName,
		Email: id.Email, DisplayName: id.Name, PlatformAdmin: id.PlatformAdmin, CanCreateWorkspace: true,
		ExpiresAt: ts(now.Add(pendingTTL)),
	})
	if err != nil {
		return Result{}, fmt.Errorf("onboarding: store pending: %w", err)
	}
	return Result{Kind: KindWizard, SetCookie: s.onboardingCookie(tok, pendingTTL)}, nil
}

func upsertLinkedUser(ctx context.Context, tx pgx.Tx, tenantID uuid.UUID, id identity) (uuid.UUID, error) {
	qq := q.New(tx)
	for range 2 {
		cur, err := qq.GetUserByEcopaSub(ctx, q.GetUserByEcopaSubParams{TenantID: tenantID, EcopaSub: pgtype.Text{String: id.Sub, Valid: true}})
		if err == nil {
			switch {
			case cur.Deactivated || cur.IdentityStatus != "active":
				return uuid.Nil(), errRejected{LoginErrorAccountDisabled}
			case cur.AppAccessStatus != "active":
				return uuid.Nil(), errRejected{LoginErrorAppAccessRevoked}
			}
			actx := actorCtx(ctx, tenantID, cur.ID)
			if cur.Email == id.Email && cur.DisplayName == id.Name && cur.PlatformAdmin == id.PlatformAdmin {
				return cur.ID, qq.SyncEcopaUser(ctx, q.SyncEcopaUserParams{
					Email: id.Email, DisplayName: id.Name, PlatformAdmin: id.PlatformAdmin, TenantID: tenantID, ID: cur.ID})
			}
			if err := qq.SyncEcopaUser(ctx, q.SyncEcopaUserParams{
				Email: id.Email, DisplayName: id.Name, PlatformAdmin: id.PlatformAdmin, TenantID: tenantID, ID: cur.ID}); err != nil {
				return uuid.Nil(), fmt.Errorf("onboarding: sync user: %w", err)
			}
			before := audit.Fields{"platform_admin": cur.PlatformAdmin, "email": cur.Email, "display_name": cur.DisplayName}
			after := audit.Fields{"platform_admin": id.PlatformAdmin, "email": id.Email, "display_name": id.Name}
			if cur.PlatformAdmin != id.PlatformAdmin {
				n, err := auth.RevokeAllForUser(ctx, tx, tenantID, cur.ID)
				if err != nil {
					return uuid.Nil(), err
				}
				after["sessions_revoked"] = n
			}
			return cur.ID, audit.Record(actx, tx, audit.Event{
				Action: "user.ecopa_synced", EntityType: audit.EntityUser, EntityID: cur.ID, Before: before, After: after,
			})
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return uuid.Nil(), fmt.Errorf("onboarding: get user: %w", err)
		}
		role := InitialRole(id.PlatformAdmin)
		userID, err := qq.CreateEcopaUser(ctx, q.CreateEcopaUserParams{
			TenantID: tenantID, Email: id.Email, DisplayName: id.Name, TenantRole: role, EcopaSub: pgtype.Text{String: id.Sub, Valid: true},
			PlatformAdmin: id.PlatformAdmin,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			continue
		}
		if err != nil {
			return uuid.Nil(), fmt.Errorf("onboarding: create user: %w", err)
		}
		return userID, audit.Record(actorCtx(ctx, tenantID, userID), tx, audit.Event{
			Action: "user.created_via_ecopa", EntityType: audit.EntityUser, EntityID: userID,
			After: audit.Fields{"role": role, "status": "active", "platform_admin": id.PlatformAdmin},
		})
	}
	return uuid.Nil(), errors.New("onboarding: user upsert did not converge")
}

func actorCtx(ctx context.Context, tenantID, userID uuid.UUID) context.Context {
	return reqctx.WithActorID(reqctx.WithTenantID(ctx, tenantID), userID)
}

type Pending struct {
	OrganizationName   string
	CanCreateWorkspace bool
}

var errNoPending = apperr.New(apperr.ErrUnauthenticated, httpx.CodeUnauthenticated, "The workspace setup link has expired. Sign in with Ecopa again.")

var errNotReady = apperr.New(apperr.ErrForbidden, CodeWorkspaceNotReady,
	"Your organization's workspace has not been set up yet. Contact your Organization Owner.")

func (s *Service) cookies() cookies.Policy {
	if s.Sessions == nil {
		return cookies.Policy{}
	}
	return s.Sessions.Cookies()
}

func (s *Service) TokenFrom(r *http.Request) string {
	v, ok := s.cookies().Read(r, cookies.Onboarding)
	if !ok || len(v) != 43 {
		return ""
	}
	if _, err := base64.RawURLEncoding.DecodeString(v); err != nil {
		return ""
	}
	return v
}

func (s *Service) Get(ctx context.Context, token string) (Pending, error) {
	if token == "" {
		return Pending{}, errNoPending
	}
	row, err := q.New(s.Pool).GlobalGetPendingOnboarding(ctx, hash(token))
	if errors.Is(err, pgx.ErrNoRows) {
		return Pending{}, errNoPending
	}
	if err != nil {
		return Pending{}, fmt.Errorf("onboarding: get pending: %w", err)
	}
	return Pending{OrganizationName: row.OrganizationName, CanCreateWorkspace: row.CanCreateWorkspace}, nil
}

type Created struct {
	TenantID  uuid.UUID
	UserID    uuid.UUID
	SetCookie string
	Replayed  bool
}

func (s *Service) CreateWorkspace(ctx context.Context, r *http.Request, token, idempotencyKey, name string) (Created, error) {
	if token == "" {
		return Created{}, errNoPending
	}
	th, kh := hash(token), hash(idempotencyKey)
	var out Created
	err := db.InTx(ctx, s.Pool, func(tx pgx.Tx) error {
		qq := q.New(tx)
		p, err := qq.GlobalConsumePendingOnboarding(ctx, q.GlobalConsumePendingOnboardingParams{
			IdempotencyKeyHash: kh, TokenHash: th})
		if errors.Is(err, pgx.ErrNoRows) {
			return s.replayOrReject(ctx, tx, r, th, kh, &out)
		}
		if err != nil {
			return fmt.Errorf("onboarding: consume pending: %w", err)
		}
		prov, err := qq.GlobalProvisionTenantForEcopaOrg(ctx, q.GlobalProvisionTenantForEcopaOrgParams{
			OrganizationID: p.EcopaOrganizationID, TenantName: name, EcopaSub: p.EcopaSub,
			Email: p.Email, DisplayName: p.DisplayName, PlatformAdmin: p.PlatformAdmin,
		})
		if err != nil {
			return fmt.Errorf("onboarding: provision tenant: %w", err)
		}
		tenantID, userID := prov.TenantID, prov.UserID
		switch prov.Outcome {
		case "created":
			actx := actorCtx(ctx, tenantID, userID)
			if err := audit.Record(actx, tx, audit.Event{
				Action: "tenant.created_via_ecopa", EntityType: audit.EntityTenant, EntityID: tenantID,
				After: audit.Fields{"name": name, "ecopa_organization_linked": true},
			}); err != nil {
				return err
			}
			if err := audit.Record(actx, tx, audit.Event{
				Action: "user.created_via_ecopa", EntityType: audit.EntityUser, EntityID: userID,
				After: audit.Fields{"tenant_role": string(authz.TenantRoleAdmin), "status": "active", "platform_admin": p.PlatformAdmin},
			}); err != nil {
				return err
			}
		case "already_linked":
			if err := qq.GlobalSetTenantContext(ctx, tenantID.String()); err != nil {
				return err
			}
			userID, err = upsertLinkedUser(ctx, tx, tenantID, identity{
				Sub: p.EcopaSub, OrgID: p.EcopaOrganizationID, OrgName: p.OrganizationName,
				Email: p.Email, Name: p.DisplayName, PlatformAdmin: p.PlatformAdmin,
			})
			if err != nil {
				return rejectProblem(err)
			}
		default:
			return fmt.Errorf("onboarding: unexpected provisioning outcome %q", prov.Outcome)
		}
		if err := qq.GlobalSetPendingOnboardingResult(ctx, q.GlobalSetPendingOnboardingResultParams{
			ResultTenantID: &tenantID, ResultUserID: &userID, TokenHash: th}); err != nil {
			return err
		}
		cookie, err := s.Sessions.CreateSession(ctx, tx, r, auth.LoginParams{
			TenantID: tenantID, UserID: userID, Provider: auth.ProviderEcopa})
		if err != nil {
			return err
		}
		out = Created{TenantID: tenantID, UserID: userID, SetCookie: cookie}
		return nil
	})
	return out, err
}

func (s *Service) replayOrReject(ctx context.Context, tx pgx.Tx, r *http.Request, th, kh []byte, out *Created) error {
	qq := q.New(tx)
	done, err := qq.GlobalGetCompletedPendingOnboarding(ctx, q.GlobalGetCompletedPendingOnboardingParams{
		TokenHash: th, IdempotencyKeyHash: kh})
	if err == nil && done.ResultTenantID != nil && done.ResultUserID != nil {
		cookie, err := s.Sessions.CreateSession(ctx, tx, r, auth.LoginParams{
			TenantID: *done.ResultTenantID, UserID: *done.ResultUserID, Provider: auth.ProviderEcopa})
		if err != nil {
			return err
		}
		*out = Created{TenantID: *done.ResultTenantID, UserID: *done.ResultUserID, SetCookie: cookie, Replayed: true}
		return nil
	}
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("onboarding: replay lookup: %w", err)
	}
	st, err := qq.GlobalPendingOnboardingState(ctx, th)
	if errors.Is(err, pgx.ErrNoRows) {
		return errNoPending
	}
	if err != nil {
		return fmt.Errorf("onboarding: pending state: %w", err)
	}
	if st.Used || !st.Live {
		return errNoPending
	}
	if !st.CanCreateWorkspace {
		return errNotReady
	}
	return errNoPending
}

func rejectProblem(err error) error {
	rej, ok := errors.AsType[errRejected](err)
	if !ok {
		return err
	}
	switch rej.code {
	case LoginErrorAppAccessRevoked:
		return apperr.New(apperr.ErrForbidden, CodeAppAccessRevoked, "Your access to this application has been revoked in Ecopa.")
	default:
		return apperr.New(apperr.ErrForbidden, CodeAccountDisabled, "Your account is disabled.")
	}
}

func newToken() (string, []byte, error) {
	b := make([]byte, tokenBytes)
	if _, err := rand.Read(b); err != nil {
		return "", nil, err
	}
	tok := base64.RawURLEncoding.EncodeToString(b)
	return tok, hash(tok), nil
}

func hash(s string) []byte {
	h := sha256.Sum256([]byte(s))
	return h[:]
}

func (s *Service) onboardingCookie(tok string, ttl time.Duration) string {
	return s.cookies().Set(cookies.Onboarding, tok, int(ttl.Seconds()))
}

func (s *Service) ClearCookie() string { return s.cookies().Clear(cookies.Onboarding) }

func ts(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }
