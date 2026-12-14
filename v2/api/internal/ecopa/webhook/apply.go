package webhook

import (
	"context"
	"encoding/json/v2"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/auth"
	"github.com/palemo/palemo/v2/api/internal/ecopa/config"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/timetracking"
)

// outcome is the receipt status and optional response code of an applied
// (or ignored/stale) event.
type outcome struct {
	status string
	code   string
}

// run is the state of one delivery inside its transaction.
type run struct {
	ctx     context.Context
	tx      pgx.Tx
	ev      event
	vals    config.Values
	cfg     *config.Store
	tenants map[uuid.UUID]bool // tenants touched (receipt target when exactly one)
	now     time.Time          // wall clock at receipt (freshness bounds)

	applied, stale int
}

// qs returns the queries on the delivery tx. Built per call (inlined, stack
// allocated): storing a *q.Queries in the heap-allocated run would make the
// linker keep the method table of q.Queries (every query name, including
// the devlogin-only ones) in the production binary
// (securitytest.TestProductionBinaryHasNoDevLogin).
func (r *run) qs() *q.Queries { return q.New(r.tx) }

func (r *run) final() outcome {
	switch {
	case r.applied > 0:
		return outcome{status: receiptApplied}
	case r.stale > 0:
		return outcome{status: receiptStale}
	default:
		return outcome{status: receiptIgnored}
	}
}

func invalid() *Response {
	rej := reject(http.StatusUnprocessableEntity, CodeInvalidPayload)
	return &rej
}

// dispatch applies the event. rej != nil is a permanent rejection (the
// transaction is rolled back); err is transient.
func (r *run) dispatch() (outcome, *Response, error) {
	switch r.ev.name {
	case EventRegistrationApproved, EventRegistrationRejected:
		return r.registration()
	}
	// Operational events: subject.app.slug (when present) must be ours.
	var op opSubject
	if err := json.Unmarshal(r.ev.subject, &op); err != nil {
		return outcome{}, invalid(), nil //nolint:nilerr // malformed payload is a 4xx rejection, not a server error
	}
	if op.App != nil && op.App.Slug != "" && r.vals.AppSlug != "" && op.App.Slug != r.vals.AppSlug {
		rej := reject(http.StatusUnprocessableEntity, CodeAppSlugMismatch)
		return outcome{}, &rej, nil
	}
	var err error
	var rej *Response
	switch r.ev.name {
	case EventAdminBootstrap:
		rej, err = r.adminBootstrap()
	case EventAccessGranted, EventAccessRestored:
		rej, err = r.accessGranted()
	case EventAccessRevoked:
		rej, err = r.accessRevoked()
	case EventUserUpdated, EventUserEnabled, EventUserDisabled, EventUserDeleted:
		rej, err = r.userLifecycle()
	default:
		// Unknown event: 200 applied, receipt ignored (forward compatibility).
	}
	if err != nil || rej != nil {
		return outcome{}, rej, err
	}
	return r.final(), nil, nil
}

// ---------------------------------------------------------------------------
// Registration callbacks (§4).
// ---------------------------------------------------------------------------

func (r *run) registration() (outcome, *Response, error) {
	var s registrationSubject
	if err := json.Unmarshal(r.ev.subject, &s); err != nil {
		return outcome{}, invalid(), nil //nolint:nilerr // malformed payload is a 4xx rejection, not a server error
	}
	v := r.vals
	if v.RegistrationStatus != config.RegistrationPending || v.RegistrationRequestID == "" ||
		string(s.RegistrationRequestID) != v.RegistrationRequestID || s.AppSlug == "" || s.AppSlug != v.AppSlug {
		rej := reject(http.StatusConflict, CodeRegistrationMismatch)
		return outcome{}, &rej, nil
	}
	ctx := r.ctx
	if r.ev.name == EventRegistrationRejected {
		reason := strings.TrimSpace(s.Reason)
		if rr := []rune(reason); len(rr) > maxReasonRunes {
			reason = string(rr[:maxReasonRunes])
		}
		for _, kv := range [][2]string{
			{config.KeyRegistrationStatus, config.RegistrationRejected},
			{config.KeyIntegrationStatus, config.StatusOff},
		} {
			if err := r.cfg.Set(ctx, r.tx, kv[0], kv[1]); err != nil {
				return outcome{}, nil, err
			}
		}
		if err := r.cfg.SetRegistrationMessage(ctx, r.tx, config.MsgRegistrationRejected, reason); err != nil {
			return outcome{}, nil, err
		}
		if err := audit.RecordPlatform(ctx, r.tx, audit.PlatformEvent{
			Action: "ecopa.registration_rejected", ActorType: audit.PlatformActorSystem,
			Before: audit.Fields{"registration_status": v.RegistrationStatus},
			After: audit.Fields{"registration_status": config.RegistrationRejected, "registration_request_id": v.RegistrationRequestID,
				"app_slug": v.AppSlug, "integration_status": config.StatusOff, "event_id": r.ev.id},
		}); err != nil {
			return outcome{}, nil, err
		}
		return outcome{status: receiptApplied, code: CodeRegistrationRejected}, nil, nil
	}

	want := strings.TrimSuffix(v.BaseURL, "/") + callbackPath
	if v.BaseURL == "" || s.RedirectURI != want {
		rej := reject(http.StatusUnprocessableEntity, CodeRedirectURIMismatch)
		return outcome{}, &rej, nil
	}
	if s.ClientID == "" || s.ClientSecret == "" || len(s.ClientID) > maxCredentialLen || len(s.ClientSecret) > maxCredentialLen {
		return outcome{}, invalid(), nil
	}
	if err := r.cfg.SetSecret(ctx, r.tx, config.KeyClientID, []byte(s.ClientID)); err != nil {
		return outcome{}, nil, err
	}
	if err := r.cfg.SetSecret(ctx, r.tx, config.KeyClientSecret, []byte(s.ClientSecret)); err != nil {
		return outcome{}, nil, err
	}
	for _, kv := range [][2]string{
		{config.KeyRedirectURI, s.RedirectURI},
		{config.KeyRegistrationStatus, config.RegistrationActive},
		{config.KeyIntegrationStatus, config.StatusOn},
	} {
		if err := r.cfg.Set(ctx, r.tx, kv[0], kv[1]); err != nil {
			return outcome{}, nil, err
		}
	}
	if err := r.cfg.SetRegistrationMessage(ctx, r.tx, "", ""); err != nil {
		return outcome{}, nil, err
	}
	if err := audit.RecordPlatform(ctx, r.tx, audit.PlatformEvent{
		Action: "ecopa.registration_approved", ActorType: audit.PlatformActorSystem,
		Before: audit.Fields{"registration_status": v.RegistrationStatus, "integration_status": v.IntegrationStatus},
		After: audit.Fields{"registration_status": config.RegistrationActive, "integration_status": config.StatusOn,
			"registration_request_id": v.RegistrationRequestID, "app_slug": v.AppSlug, "redirect_uri": s.RedirectURI,
			"has_client_id": true, "has_client_secret": true, "event_id": r.ev.id},
	}); err != nil {
		return outcome{}, nil, err
	}
	return outcome{status: receiptApplied, code: CodeRegistrationActivated}, nil, nil
}

// ---------------------------------------------------------------------------
// Tenant helpers.
// ---------------------------------------------------------------------------

// enter switches the RLS tenant of the transaction and returns a ctx whose
// audit events are recorded in that tenant as actor 'system'.
func (r *run) enter(tenant uuid.UUID) (context.Context, error) {
	if err := r.qs().GlobalEcopaSetTenant(r.ctx, tenant.String()); err != nil {
		return nil, err
	}
	r.tenants[tenant] = true
	return reqctx.WithTenantID(r.ctx, tenant), nil
}

// tenantByOrg resolves the tenant of an Ecopa organization (ok=false: none).
func (r *run) tenantByOrg(org flexID) (uuid.UUID, bool, error) {
	if !org.valid(maxOrgIDLen) {
		return uuid.Nil(), false, nil
	}
	t, err := r.qs().GlobalEcopaTenantByOrg(r.ctx, string(org))
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil(), false, nil
	}
	if err != nil {
		return uuid.Nil(), false, err
	}
	return t, true, nil
}

func (r *run) refs(sub flexID) ([]q.GlobalEcopaUserRefsBySubRow, error) {
	return r.qs().GlobalEcopaUserRefsBySub(r.ctx, string(sub))
}

// invalidatePending closes the subject's open case-2 onboardings
// (oidc_pending_onboardings, AUTHN-1) so a revoked, disabled, deleted or
// re-flagged identity cannot create a workspace with the claims of its
// earlier login (POST …/onboarding/workspace → 401, sign in again). It runs
// before the users lookup: the subject usually has no users row yet (E7).
// platformAdmin nil = every open row; otherwise only rows whose stored flag
// differs.
func (r *run) invalidatePending(sub flexID, platformAdmin *bool) error {
	var pa pgtype.Bool
	if platformAdmin != nil {
		pa = pgtype.Bool{Bool: *platformAdmin, Valid: true}
	}
	n, err := r.qs().GlobalInvalidatePendingOnboardingsBySub(r.ctx, q.GlobalInvalidatePendingOnboardingsBySubParams{
		EcopaSub: string(sub), PlatformAdmin: pa})
	if err != nil || n == 0 {
		return err
	}
	r.applied++
	return audit.RecordPlatform(r.ctx, r.tx, audit.PlatformEvent{
		Action: "ecopa.pending_onboarding_invalidated", ActorType: audit.PlatformActorSystem,
		After: audit.Fields{"ecopa_sub": string(sub), "invalidated": n, "reason": r.ev.name, "event_id": r.ev.id},
	})
}

type userRow = q.EcopaEventGetUserByIDForUpdateRow

func (r *run) lockByID(ctx context.Context, tenant, id uuid.UUID) (userRow, bool, error) {
	u, err := r.qs().EcopaEventGetUserByIDForUpdate(ctx, q.EcopaEventGetUserByIDForUpdateParams{TenantID: tenant, ID: id})
	if errors.Is(err, pgx.ErrNoRows) {
		return userRow{}, false, nil
	}
	return u, err == nil, err
}

func (r *run) lockBySub(ctx context.Context, tenant uuid.UUID, sub flexID) (userRow, bool, error) {
	u, err := r.qs().EcopaEventGetUserForUpdate(ctx, q.EcopaEventGetUserForUpdateParams{TenantID: tenant, EcopaSub: string(sub)})
	if errors.Is(err, pgx.ErrNoRows) {
		return userRow{}, false, nil
	}
	return userRow(u), err == nil, err
}

// isStale: the event is older than the user's logical clock.
func (r *run) isStale(clock pgtype.Timestamptz) bool {
	return clock.Valid && r.ev.occurred.Before(clock.Time)
}

func (r *run) record(ctx context.Context, action string, userID uuid.UUID, before, after audit.Fields) error {
	if after == nil {
		after = audit.Fields{}
	}
	after["event_id"] = r.ev.id
	return audit.Record(ctx, r.tx, audit.Event{Action: action, EntityType: audit.EntityUser, EntityID: userID,
		Before: before, After: after, System: true})
}

// createUser inserts an Ecopa user in the current tenant. ok=false when the
// payload lacks a usable email/name (nothing created).
func (r *run) createUser(ctx context.Context, tenant uuid.UUID, sub flexID, email, name, role string, accessClock bool) (bool, error) {
	email = normEmail(email)
	name = normName(name)
	if email == "" {
		return false, nil
	}
	if name == "" {
		name = email[:strings.Index(email, "@")]
	}
	p := q.EcopaEventInsertUserParams{TenantID: tenant, Email: email, DisplayName: name, Role: role,
		EcopaSub: pgtype.Text{String: string(sub), Valid: true}}
	if accessClock {
		p.EcopaAccessEventAt = pgtype.Timestamptz{Time: r.ev.occurred, Valid: true}
	}
	id, err := r.qs().EcopaEventInsertUser(ctx, p)
	if errors.Is(err, pgx.ErrNoRows) {
		// Created concurrently by another event (lost the race on the unique key): retry.
		return false, errors.New("webhook: concurrent user insert")
	}
	if err != nil {
		return false, err
	}
	r.applied++
	return true, r.record(ctx, "user.ecopa_created", id, nil,
		audit.Fields{"role": role, "app_access_status": "active", "source": r.ev.name})
}

// ---------------------------------------------------------------------------
// app.admin_bootstrap
// ---------------------------------------------------------------------------

// Freshness bound of app.admin_bootstrap (AUTHN-3). The event has no
// per-user logical clock and the HMAC covers only the body, so a captured
// delivery would re-apply once its receipt is purged (90 days,
// GlobalDeleteOldWebhookReceipts). Deliveries whose occurred_at is older
// than bootstrapMaxAge (strictly shorter than the receipt retention) or more
// than bootstrapMaxSkew in the future answer 200 with receipt "stale" and
// no effect. Decision without owner (ECOPA.md §17); an operator replay must
// carry a fresh occurred_at.
const (
	bootstrapMaxAge  = 60 * 24 * time.Hour
	bootstrapMaxSkew = 5 * time.Minute
)

func (r *run) adminBootstrap() (*Response, error) {
	var s bootstrapSubject
	if err := json.Unmarshal(r.ev.subject, &s); err != nil || len(s.Admins) > maxAdmins {
		return invalid(), nil //nolint:nilerr // malformed payload is a 4xx rejection, not a server error
	}
	if r.ev.occurred.Before(r.now.Add(-bootstrapMaxAge)) || r.ev.occurred.After(r.now.Add(bootstrapMaxSkew)) {
		r.stale++
		return nil, nil
	}
	// One org → tenant lookup per organization per delivery (PERF-7).
	type orgTenant struct {
		id uuid.UUID
		ok bool
	}
	type entry struct {
		tenant uuid.UUID
		ref    userRef
	}
	orgs := map[flexID]orgTenant{}
	entries := make([]entry, 0, len(s.Admins))
	for _, a := range s.Admins {
		if !a.ID.valid(maxSubLen) || a.Organization == nil {
			continue // no subject or no organization: tenant unknown → ignored
		}
		ot, seen := orgs[a.Organization.ID]
		if !seen {
			id, ok, err := r.tenantByOrg(a.Organization.ID)
			if err != nil {
				return nil, err
			}
			ot = orgTenant{id: id, ok: ok}
			orgs[a.Organization.ID] = ot
		}
		if !ot.ok {
			continue // organization without tenant → ignored (E7)
		}
		entries = append(entries, entry{tenant: ot.id, ref: a})
	}
	// Lock order (no lock-order deadlock with users.Update): per tenant, in
	// tenant id order, first the active-admin set in id order exactly as
	// users.Update takes it (LockActiveAdmins), then the payload subjects
	// sorted by subject. Concurrent bootstraps and admin demotions therefore
	// serialize on the admin set instead of crossing locks. The sort is
	// stable, so a subject repeated in the payload is still applied in
	// payload order (first occurrence first); each subject is independent,
	// so the outcome equals the payload-order processing. The RLS tenant is
	// switched once per tenant.
	slices.SortStableFunc(entries, func(a, b entry) int {
		if c := a.tenant.Compare(b.tenant); c != 0 {
			return c
		}
		return strings.Compare(string(a.ref.ID), string(b.ref.ID))
	})
	cur, ctx := uuid.Nil(), r.ctx
	for _, e := range entries {
		a, tenant := e.ref, e.tenant
		if tenant != cur {
			c, err := r.enter(tenant)
			if err != nil {
				return nil, err
			}
			if _, err := r.qs().LockActiveAdmins(c, tenant); err != nil {
				return nil, err
			}
			cur, ctx = tenant, c
		}
		u, found, err := r.lockBySub(ctx, tenant, a.ID)
		if err != nil {
			return nil, err
		}
		if !found {
			if _, err := r.createUser(ctx, tenant, a.ID, a.Email, a.Name, "admin", false); err != nil {
				return nil, err
			}
			continue
		}
		if u.Role == "admin" {
			continue
		}
		if err := r.qs().EcopaEventPromoteAdmin(ctx, q.EcopaEventPromoteAdminParams{TenantID: tenant, ID: u.ID}); err != nil {
			return nil, err
		}
		r.applied++
		if err := r.record(ctx, "user.ecopa_bootstrap_admin", u.ID,
			audit.Fields{"role": u.Role}, audit.Fields{"role": "admin"}); err != nil {
			return nil, err
		}
	}
	return nil, nil
}

// ---------------------------------------------------------------------------
// app.access.*
// ---------------------------------------------------------------------------

func (s accessSubject) sub() flexID {
	if s.UserID != "" {
		return s.UserID
	}
	if s.User != nil {
		return s.User.ID
	}
	return ""
}

func (s accessSubject) org() flexID {
	if s.Organization != nil {
		return s.Organization.ID
	}
	if s.User != nil && s.User.Organization != nil {
		return s.User.Organization.ID
	}
	return ""
}

func (r *run) accessGranted() (*Response, error) {
	var s accessSubject
	if err := json.Unmarshal(r.ev.subject, &s); err != nil {
		return invalid(), nil //nolint:nilerr // malformed payload is a 4xx rejection, not a server error
	}
	sub := s.sub()
	if !sub.valid(maxSubLen) {
		return invalid(), nil
	}
	var email, name string
	if s.User != nil {
		email, name = s.User.Email, s.User.Name
	}
	if org := s.org(); org != "" {
		tenant, ok, err := r.tenantByOrg(org)
		if err != nil || !ok {
			return nil, err // no tenant → ignored; the user is created at login (case 1/2)
		}
		ctx, err := r.enter(tenant)
		if err != nil {
			return nil, err
		}
		u, found, err := r.lockBySub(ctx, tenant, sub)
		if err != nil {
			return nil, err
		}
		if !found {
			_, err := r.createUser(ctx, tenant, sub, email, name, "staff", true)
			return nil, err
		}
		return nil, r.grant(ctx, tenant, u, email, name)
	}
	// No organization in the payload: restore admission on the rows that
	// already exist for this subject (no tenant can be chosen for a new row).
	refs, err := r.refs(sub)
	if err != nil {
		return nil, err
	}
	for _, ref := range refs {
		ctx, err := r.enter(ref.TenantID)
		if err != nil {
			return nil, err
		}
		u, found, err := r.lockByID(ctx, ref.TenantID, ref.UserID)
		if err != nil {
			return nil, err
		}
		if found {
			if err := r.grant(ctx, ref.TenantID, u, email, name); err != nil {
				return nil, err
			}
		}
	}
	return nil, nil
}

// grant marks admission active (unless stale) and refreshes the profile.
// The local role is never changed.
func (r *run) grant(ctx context.Context, tenant uuid.UUID, u userRow, email, name string) error {
	if r.isStale(u.EcopaAccessEventAt) {
		r.stale++
		return nil
	}
	if err := r.qs().EcopaEventSetAccess(ctx, q.EcopaEventSetAccessParams{AppAccessStatus: "active",
		OccurredAt: pgtype.Timestamptz{Time: r.ev.occurred, Valid: true}, TenantID: tenant, ID: u.ID}); err != nil {
		return err
	}
	if e, n := normEmail(email), normName(name); (e != "" && e != u.Email) || (n != "" && n != u.DisplayName) {
		if err := r.qs().EcopaEventSetProfile(ctx, q.EcopaEventSetProfileParams{Email: optText(e), DisplayName: optText(n),
			TenantID: tenant, ID: u.ID}); err != nil {
			return err
		}
	}
	r.applied++
	if u.AppAccessStatus == "active" {
		return nil
	}
	return r.record(ctx, "user.ecopa_access_"+strings.TrimPrefix(r.ev.name, "app.access."), u.ID,
		audit.Fields{"app_access_status": u.AppAccessStatus}, audit.Fields{"app_access_status": "active"})
}

func (r *run) accessRevoked() (*Response, error) {
	var s accessSubject
	if err := json.Unmarshal(r.ev.subject, &s); err != nil {
		return invalid(), nil //nolint:nilerr // malformed payload is a 4xx rejection, not a server error
	}
	sub := s.sub()
	if !sub.valid(maxSubLen) {
		return invalid(), nil
	}
	if err := r.invalidatePending(sub, nil); err != nil {
		return nil, err
	}
	refs, err := r.refs(sub)
	if err != nil {
		return nil, err
	}
	for _, ref := range refs {
		ctx, err := r.enter(ref.TenantID)
		if err != nil {
			return nil, err
		}
		u, found, err := r.lockByID(ctx, ref.TenantID, ref.UserID)
		if err != nil || !found {
			if err != nil {
				return nil, err
			}
			continue
		}
		stale := r.isStale(u.EcopaAccessEventAt)
		if !stale {
			if err := r.qs().EcopaEventSetAccess(ctx, q.EcopaEventSetAccessParams{AppAccessStatus: "revoked",
				OccurredAt: pgtype.Timestamptz{Time: r.ev.occurred, Valid: true}, TenantID: ref.TenantID, ID: u.ID}); err != nil {
				return nil, err
			}
		}
		// Sessions are revoked even for a stale event (only forces a new login).
		if err := r.revoke(ctx, ref.TenantID, u, stale, "app_access_status", u.AppAccessStatus, "revoked"); err != nil {
			return nil, err
		}
	}
	return nil, nil
}

// revoke revokes the user's sessions, counts the row as applied or stale
// and audits the state change and/or the revoked sessions.
func (r *run) revoke(ctx context.Context, tenant uuid.UUID, u userRow, stale bool, field string, from, to any) error {
	n, err := auth.RevokeAllForUser(ctx, r.tx, tenant, u.ID)
	if err != nil {
		return err
	}
	if !stale && field != "platform_admin" {
		// Access revoked / identity disabled or deleted: stop the running
		// timer (audited time_entry.system_stop, reason user_deactivated).
		if _, err := timetracking.StopUserTimer(ctx, r.tx, tenant, u.ID, timetracking.ReasonUserDeactivated); err != nil {
			return err
		}
	}
	if stale {
		r.stale++
	} else {
		r.applied++
	}
	changed := !stale && from != to
	if !changed && n == 0 {
		return nil
	}
	before, after := audit.Fields{}, audit.Fields{"revoked_sessions": n}
	if changed {
		before[field], after[field] = from, to
	}
	if stale {
		after["stale"] = true
	}
	return r.record(ctx, "user.ecopa_"+strings.ReplaceAll(strings.TrimPrefix(strings.TrimPrefix(r.ev.name, "app."), "user."), ".", "_"),
		u.ID, before, after)
}

// ---------------------------------------------------------------------------
// user.*
// ---------------------------------------------------------------------------

func (r *run) userLifecycle() (*Response, error) {
	var s userSubject
	if err := json.Unmarshal(r.ev.subject, &s); err != nil {
		return invalid(), nil //nolint:nilerr // malformed payload is a 4xx rejection, not a server error
	}
	if !s.ID.valid(maxSubLen) {
		return invalid(), nil
	}
	switch {
	case r.ev.name == EventUserDisabled || r.ev.name == EventUserDeleted,
		r.ev.name == EventUserUpdated && s.Status != nil && !*s.Status:
		if err := r.invalidatePending(s.ID, nil); err != nil {
			return nil, err
		}
	case r.ev.name == EventUserUpdated && s.PlatformAdmin != nil:
		if err := r.invalidatePending(s.ID, s.PlatformAdmin); err != nil {
			return nil, err
		}
	}
	refs, err := r.refs(s.ID)
	if err != nil {
		return nil, err
	}
	email, name := normEmail(s.Email), normName(s.Name)
	// Profile and platform_admin changes from user.updated apply only to rows
	// in the tenant linked to subject.organization when it is present: a
	// tenant admin may link a local row to any sub, and must not receive
	// another organization's profile data or flags. Session revocation and
	// the disabled status still apply to every row of the sub.
	orgScoped, orgTenant := false, uuid.Nil()
	if r.ev.name == EventUserUpdated && s.Organization != nil && s.Organization.ID != "" {
		orgScoped = true
		t, ok, err := r.tenantByOrg(s.Organization.ID)
		if err != nil {
			return nil, err
		}
		if ok {
			orgTenant = t
		}
	}
	for _, ref := range refs {
		ctx, err := r.enter(ref.TenantID)
		if err != nil {
			return nil, err
		}
		u, found, err := r.lockByID(ctx, ref.TenantID, ref.UserID)
		if err != nil {
			return nil, err
		}
		if !found {
			continue
		}
		stale := r.isStale(u.EcopaIdentityEventAt)
		occ := pgtype.Timestamptz{Time: r.ev.occurred, Valid: true}
		switch r.ev.name {
		case EventUserUpdated:
			inOrg := !orgScoped || ref.TenantID == orgTenant
			paChanged := inOrg && s.PlatformAdmin != nil && *s.PlatformAdmin != u.PlatformAdmin
			// status:false in the snapshot disables an active identity (never
			// undoes "deleted"); a delayed user.disabled would otherwise be
			// stale behind this event's clock and never block login.
			disable := s.Status != nil && !*s.Status && u.IdentityStatus == "active"
			if stale {
				if !paChanged && !disable {
					r.stale++
					continue
				}
				// Safe direction: force a new login that re-reads the claim.
				field, from, to := "identity_status", any(u.IdentityStatus), any("disabled")
				if paChanged {
					field, from, to = "platform_admin", u.PlatformAdmin, *s.PlatformAdmin
				}
				if err := r.revoke(ctx, ref.TenantID, u, true, field, from, to); err != nil {
					return nil, err
				}
				continue
			}
			p := q.EcopaEventSetIdentityParams{IdentityStatus: u.IdentityStatus, OccurredAt: occ, TenantID: ref.TenantID, ID: u.ID}
			if disable {
				p.IdentityStatus = "disabled"
			}
			if inOrg {
				p.Email, p.DisplayName = optText(email), optText(name)
				if s.PlatformAdmin != nil {
					p.PlatformAdmin = pgtype.Bool{Bool: *s.PlatformAdmin, Valid: true}
				}
			}
			if err := r.qs().EcopaEventSetIdentity(ctx, p); err != nil {
				return nil, err
			}
			if !paChanged && !disable {
				r.applied++
				continue
			}
			if disable {
				if err := r.revoke(ctx, ref.TenantID, u, false, "identity_status", u.IdentityStatus, "disabled"); err != nil {
					return nil, err
				}
			}
			if paChanged {
				if err := r.revoke(ctx, ref.TenantID, u, false, "platform_admin", u.PlatformAdmin, *s.PlatformAdmin); err != nil {
					return nil, err
				}
			}
		case EventUserEnabled:
			if stale {
				r.stale++
				continue
			}
			if err := r.qs().EcopaEventSetIdentity(ctx, q.EcopaEventSetIdentityParams{IdentityStatus: "active",
				OccurredAt: occ, TenantID: ref.TenantID, ID: u.ID}); err != nil {
				return nil, err
			}
			r.applied++
			if u.IdentityStatus != "active" {
				if err := r.record(ctx, "user.ecopa_enabled", u.ID,
					audit.Fields{"identity_status": u.IdentityStatus}, audit.Fields{"identity_status": "active"}); err != nil {
					return nil, err
				}
			}
		default: // user.disabled, user.deleted
			to := strings.TrimPrefix(r.ev.name, "user.")
			if !stale {
				if err := r.qs().EcopaEventSetIdentity(ctx, q.EcopaEventSetIdentityParams{IdentityStatus: to,
					OccurredAt: occ, TenantID: ref.TenantID, ID: u.ID}); err != nil {
					return nil, err
				}
			}
			if err := r.revoke(ctx, ref.TenantID, u, stale, "identity_status", u.IdentityStatus, to); err != nil {
				return nil, err
			}
		}
	}
	return nil, nil
}
