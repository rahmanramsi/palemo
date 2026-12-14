// Package onboarding resolves the tenant of a verified Ecopa identity
// (ECOPA.md §5: three cases), upserts users by (tenant, ecopa_sub) and runs
// the workspace wizard (oidc_pending_onboardings,
// auth_provision_tenant_for_ecopa_org). Owner: ecopa-sso.
//
// The tenant is always derived from organization.id of the verified ID
// token, never from email, slug, name or a client choice. Claims role,
// app_role and email never grant tenant roles: app_role == "admin" only
// decides whether the case-2 wizard is offered (§3a); initial roles follow
// InitialRole and are never synced again (no automatic demotion).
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

// Problem codes (documented in openapi.yaml: 403 / 409).
const (
	CodeWorkspaceNotReady = "workspace_not_ready"
	CodeAccountDisabled   = "account_disabled"
	CodeAppAccessRevoked  = "app_access_revoked"
)

// Login error values for /login?error=<value> (contract EcopaLoginError;
// not problem codes).
const (
	LoginErrorNoOrganization    = "ecopa_no_organization"
	LoginErrorTokenInvalid      = "ecopa_token_invalid" //nolint:gosec // login error code, not a credential
	LoginErrorWorkspaceNotReady = "workspace_not_ready"
	LoginErrorAccountDisabled   = "account_disabled"
	LoginErrorAppAccessRevoked  = "app_access_revoked"
)

// OnboardingCookie is the secure name of the cookie that carries the case-2
// pending record token (15 min). The name actually used comes from the
// session service's cookies.Policy (it differs only in the local insecure
// development mode).
const (
	OnboardingCookie = cookies.OnboardingName
	pendingTTL       = 15 * time.Minute
	tokenBytes       = 32
)

// Service runs the three onboarding cases.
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

// Kind is the outcome of a callback login.
type Kind int

const (
	// KindSession: case 1, session created (SetCookie = session cookie).
	KindSession Kind = iota + 1
	// KindWizard: case 2, pending record stored (SetCookie = onboarding cookie).
	KindWizard
	// KindRejected: LoginError says why (no session, nothing written).
	KindRejected
)

// Result of Login.
type Result struct {
	Kind       Kind
	LoginError string
	SetCookie  string
	TenantID   uuid.UUID
	UserID     uuid.UUID
}

// identity is the normalized verified identity.
type identity struct {
	Sub, OrgID, OrgName, Email, Name string
	PlatformAdmin                    bool
}

// normalize validates the claims needed to create or sync a user (email
// normalized like local accounts; display name trimmed, ≤ 200 runes).
func normalize(c oidcrp.IDClaims) (identity, string) {
	if c.Organization == nil {
		return identity{}, LoginErrorNoOrganization
	}
	email := strings.ToLower(strings.TrimSpace(c.Email))
	if n := utf8.RuneCountInString(email); n < 3 || n > 320 || strings.Index(email, "@") < 1 || !utf8.ValidString(email) ||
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

// InitialRole is the role of a users row created on first Ecopa login
// (§3a, E6): admin for the Platform Owner in its organization's tenant,
// otherwise staff. Wizard creators get admin from the provisioning function;
// app.admin_bootstrap is handled by the webhook. Never re-synced.
func InitialRole(platformAdmin bool) string {
	if platformAdmin {
		return string(authz.RoleAdmin)
	}
	return string(authz.RoleStaff)
}

// errRejected rolls the transaction back and carries the login error.
type errRejected struct{ code string }

func (e errRejected) Error() string { return "onboarding: rejected: " + e.code }

// Login applies §5 to a verified identity: case 1 (linked tenant) creates or
// syncs the user and a session (rotation, oidc_sid when present); case 2
// (no tenant, app_role "admin") stores a pending onboarding; case 3 rejects
// with workspace_not_ready.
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

// upsertLinkedUser is case 1 inside the tenant transaction: find the user by
// (tenant, ecopa_sub); reject blocked users (deactivated, identity not
// active, App Access revoked — a successful login never restores access,
// E16); sync email/name/platform_admin (a platform_admin change revokes the
// user's sessions, §12); or create the user with InitialRole. Audited with
// the user as actor.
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
			TenantID: tenantID, Email: id.Email, DisplayName: id.Name, Role: role, EcopaSub: pgtype.Text{String: id.Sub, Valid: true},
			PlatformAdmin: id.PlatformAdmin,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			continue // concurrent first login created it: read again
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

// actorCtx scopes audit records to the tenant with the signing-in user as
// actor (there is no session principal yet).
func actorCtx(ctx context.Context, tenantID, userID uuid.UUID) context.Context {
	return reqctx.WithActorID(reqctx.WithTenantID(ctx, tenantID), userID)
}

// Pending is the onboarding screen data.
type Pending struct {
	OrganizationName   string
	CanCreateWorkspace bool
}

// errNoPending: no/expired/used onboarding cookie → 401.
var errNoPending = apperr.New(apperr.ErrUnauthenticated, httpx.CodeUnauthenticated, "The workspace setup link has expired. Sign in with Ecopa again.")

var errNotReady = apperr.New(apperr.ErrForbidden, CodeWorkspaceNotReady,
	"Your organization's workspace has not been set up yet. Contact your Organization Owner.")

// cookies is the shared cookie policy (secure zero value without Sessions).
func (s *Service) cookies() cookies.Policy {
	if s.Sessions == nil {
		return cookies.Policy{}
	}
	return s.Sessions.Cookies()
}

// TokenFrom returns the onboarding cookie value ("" when absent/malformed).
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

// Get returns the pending onboarding of token (401 when absent/expired/used).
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

// Created is the result of CreateWorkspace.
type Created struct {
	TenantID  uuid.UUID
	UserID    uuid.UUID
	SetCookie string
	// Replayed: answered from a completed onboarding with the same
	// Idempotency-Key (no new tenant).
	Replayed bool
}

// CreateWorkspace is case 2 step 2 (POST …/onboarding/workspace), in ONE
// transaction: consume the pending record atomically (records the
// Idempotency-Key hash), call auth_provision_tenant_for_ecopa_org, audit
// tenant.created_via_ecopa (actor = new admin), create the session. When
// another owner linked the organization first (already_linked) the caller
// is processed as case 1 in that tenant (role per InitialRole, i.e. staff
// unless Platform Owner). A retry with the same cookie and key answers for
// the same user with a fresh session. name must be trimmed, 1..200.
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
				After: audit.Fields{"role": string(authz.RoleAdmin), "status": "active", "platform_admin": p.PlatformAdmin},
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

// ClearCookie deletes the onboarding cookie.
func (s *Service) ClearCookie() string { return s.cookies().Clear(cookies.Onboarding) }

func ts(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }
