package webhook

import (
	"context"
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

var auditActionOfEvent = map[string]string{
	EventAccessGranted:  "user.ecopa_access_granted",
	EventAccessRestored: "user.ecopa_access_restored",
	EventAccessRevoked:  "user.ecopa_access_revoked",
	EventUserUpdated:    "user.ecopa_updated",
	EventUserEnabled:    "user.ecopa_enabled",
	EventUserDisabled:   "user.ecopa_disabled",
	EventUserDeleted:    "user.ecopa_deleted",
}

type outcome struct {
	status string
	code   string
}

type run struct {
	ctx            context.Context
	tx             pgx.Tx
	ev             event
	vals           config.Values
	cfg            *config.Store
	touchedTenants map[uuid.UUID]bool
	receivedAt     time.Time

	applied, stale int
}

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

func (r *run) dispatch() (outcome, *Response, error) {
	switch r.ev.name {
	case EventRegistrationApproved, EventRegistrationRejected:
		return r.registration()
	}
	var op opSubject
	if isMalformedJSON(r.ev.subject, &op) {
		return outcome{}, invalid(), nil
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
	}
	if err != nil || rej != nil {
		return outcome{}, rej, err
	}
	return r.final(), nil, nil
}

func (r *run) registration() (outcome, *Response, error) {
	var s registrationSubject
	if isMalformedJSON(r.ev.subject, &s) {
		return outcome{}, invalid(), nil
	}
	v := r.vals
	requestID := string(s.RegistrationRequestID)
	knownRequest := v.RegistrationStatus == config.RegistrationPending && v.RegistrationRequestID != "" && requestID == v.RegistrationRequestID
	lostResponse := v.RegistrationOutcomeUnknown() && s.RegistrationRequestID.valid(maxRegistrationRequestIDLen)
	if (!knownRequest && !lostResponse) || s.AppSlug == "" || s.AppSlug != v.AppSlug {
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
			{config.KeyRegistrationRequestID, requestID},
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
			After: audit.Fields{"registration_status": config.RegistrationRejected, "registration_request_id": requestID,
				"registration_response_lost": lostResponse,
				"app_slug":                   v.AppSlug, "integration_status": config.StatusOff, "event_id": r.ev.id},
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
		{config.KeyRegistrationRequestID, requestID},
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
			"registration_request_id": requestID, "registration_response_lost": lostResponse, "app_slug": v.AppSlug, "redirect_uri": s.RedirectURI,
			"has_client_id": true, "has_client_secret": true, "event_id": r.ev.id},
	}); err != nil {
		return outcome{}, nil, err
	}
	return outcome{status: receiptApplied, code: CodeRegistrationActivated}, nil, nil
}

func (r *run) enter(tenant uuid.UUID) (context.Context, error) {
	if err := r.qs().GlobalEcopaSetTenant(r.ctx, tenant.String()); err != nil {
		return nil, err
	}
	r.touchedTenants[tenant] = true
	return reqctx.WithTenantID(r.ctx, tenant), nil
}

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

func (r *run) createUser(ctx context.Context, tenant uuid.UUID, sub flexID, email, name string, tenantRole pgtype.Text, accessClock bool) (bool, error) {
	email = normEmail(email)
	name = normName(name)
	if email == "" {
		return false, nil
	}
	if name == "" {
		name = email[:strings.Index(email, "@")]
	}
	p := q.EcopaEventInsertUserParams{TenantID: tenant, Email: email, DisplayName: name, TenantRole: tenantRole,
		EcopaSub: pgtype.Text{String: string(sub), Valid: true}}
	if accessClock {
		p.EcopaAccessEventAt = pgtype.Timestamptz{Time: r.ev.occurred, Valid: true}
	}
	id, err := r.qs().EcopaEventInsertUser(ctx, p)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, errors.New("webhook: concurrent user insert")
	}
	if err != nil {
		return false, err
	}
	r.applied++
	return true, r.record(ctx, "user.ecopa_created", id, nil,
		audit.Fields{"tenant_role": textOrNil(tenantRole), "app_access_status": "active", "source": r.ev.name})
}

const (
	bootstrapMaxAge  = 60 * 24 * time.Hour
	bootstrapMaxSkew = 5 * time.Minute
)

func (r *run) adminBootstrap() (*Response, error) {
	var s bootstrapSubject
	if isMalformedJSON(r.ev.subject, &s) || len(s.Admins) > maxBootstrapAdminsPerDelivery {
		return invalid(), nil
	}
	if r.ev.occurred.Before(r.receivedAt.Add(-bootstrapMaxAge)) || r.ev.occurred.After(r.receivedAt.Add(bootstrapMaxSkew)) {
		r.stale++
		return nil, nil
	}
	type orgTenant struct {
		id uuid.UUID
		ok bool
	}
	type entry struct {
		tenant uuid.UUID
		ref    userRef
	}
	tenantLookedUpOncePerOrg := map[flexID]orgTenant{}
	entries := make([]entry, 0, len(s.Admins))
	for _, a := range s.Admins {
		if !a.ID.valid(maxSubLen) || a.Organization == nil {
			continue
		}
		ot, seen := tenantLookedUpOncePerOrg[a.Organization.ID]
		if !seen {
			id, ok, err := r.tenantByOrg(a.Organization.ID)
			if err != nil {
				return nil, err
			}
			ot = orgTenant{id: id, ok: ok}
			tenantLookedUpOncePerOrg[a.Organization.ID] = ot
		}
		if !ot.ok {
			continue
		}
		entries = append(entries, entry{tenant: ot.id, ref: a})
	}
	lockOrderTenantThenSubjectAfterActiveAdminsLikeUsersUpdate := func(a, b entry) int {
		if c := a.tenant.Compare(b.tenant); c != 0 {
			return c
		}
		return strings.Compare(string(a.ref.ID), string(b.ref.ID))
	}
	slices.SortStableFunc(entries, lockOrderTenantThenSubjectAfterActiveAdminsLikeUsersUpdate)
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
			if _, err := r.createUser(ctx, tenant, a.ID, a.Email, a.Name, pgtype.Text{String: "admin", Valid: true}, false); err != nil {
				return nil, err
			}
			continue
		}
		if u.TenantRole.String == "admin" {
			continue
		}
		if err := r.qs().EcopaEventPromoteAdmin(ctx, q.EcopaEventPromoteAdminParams{TenantID: tenant, ID: u.ID}); err != nil {
			return nil, err
		}
		r.applied++
		if err := r.record(ctx, "user.ecopa_bootstrap_admin", u.ID,
			audit.Fields{"tenant_role": textOrNil(u.TenantRole)}, audit.Fields{"tenant_role": "admin"}); err != nil {
			return nil, err
		}
	}
	return nil, nil
}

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
	if isMalformedJSON(r.ev.subject, &s) {
		return invalid(), nil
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
			return nil, err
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
			_, err := r.createUser(ctx, tenant, sub, email, name, pgtype.Text{}, true)
			return nil, err
		}
		return nil, r.grant(ctx, tenant, u, email, name)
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
	return r.record(ctx, auditActionOfEvent[r.ev.name], u.ID,
		audit.Fields{"app_access_status": u.AppAccessStatus}, audit.Fields{"app_access_status": "active"})
}

func (r *run) accessRevoked() (*Response, error) {
	var s accessSubject
	if isMalformedJSON(r.ev.subject, &s) {
		return invalid(), nil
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
		if err := r.revoke(ctx, ref.TenantID, u, stale, "app_access_status", u.AppAccessStatus, "revoked"); err != nil {
			return nil, err
		}
	}
	return nil, nil
}

func (r *run) revoke(ctx context.Context, tenant uuid.UUID, u userRow, stale bool, field string, from, to any) error {
	n, err := auth.RevokeAllForUser(ctx, r.tx, tenant, u.ID)
	if err != nil {
		return err
	}
	deactivatesUser := !stale && field != "platform_admin"
	if deactivatesUser {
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
	return r.record(ctx, auditActionOfEvent[r.ev.name], u.ID, before, after)
}

func (r *run) userLifecycle() (*Response, error) {
	var s userSubject
	if isMalformedJSON(r.ev.subject, &s) {
		return invalid(), nil
	}
	if !s.ID.valid(maxSubLen) {
		return invalid(), nil
	}
	switch {
	case r.ev.name == EventUserDisabled || r.ev.name == EventUserDeleted,
		r.ev.name == EventUserUpdated && s.AccountEnabled != nil && !*s.AccountEnabled:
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
	profileScopedToPayloadOrgTenant, orgTenant := false, uuid.Nil()
	if r.ev.name == EventUserUpdated && s.Organization != nil && s.Organization.ID != "" {
		profileScopedToPayloadOrgTenant = true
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
			mayReceiveProfileAndFlags := !profileScopedToPayloadOrgTenant || ref.TenantID == orgTenant
			paChanged := mayReceiveProfileAndFlags && s.PlatformAdmin != nil && *s.PlatformAdmin != u.PlatformAdmin
			snapshotDisablesActiveIdentity := s.AccountEnabled != nil && !*s.AccountEnabled && u.IdentityStatus == "active"
			if stale {
				if !paChanged && !snapshotDisablesActiveIdentity {
					r.stale++
					continue
				}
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
			if snapshotDisablesActiveIdentity {
				p.IdentityStatus = "disabled"
			}
			if mayReceiveProfileAndFlags {
				p.Email, p.DisplayName = optText(email), optText(name)
				if s.PlatformAdmin != nil {
					p.PlatformAdmin = pgtype.Bool{Bool: *s.PlatformAdmin, Valid: true}
				}
			}
			if err := r.qs().EcopaEventSetIdentity(ctx, p); err != nil {
				return nil, err
			}
			if !paChanged && !snapshotDisablesActiveIdentity {
				r.applied++
				continue
			}
			if snapshotDisablesActiveIdentity {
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
				if err := r.record(ctx, auditActionOfEvent[EventUserEnabled], u.ID,
					audit.Fields{"identity_status": u.IdentityStatus}, audit.Fields{"identity_status": "active"}); err != nil {
					return nil, err
				}
			}
		default:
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

func textOrNil(t pgtype.Text) any {
	if !t.Valid {
		return nil
	}
	return t.String
}
