// Package cli implements the server-side operator commands (ECOPA.md §4,
// §5 case 1, §9, §16b), dispatched by cmd/api/main.go as
//
//	palemo-api ecopa register --ecopa-url https://… --name Palemo --slug palemo [--force-new --reason "…"]
//	palemo-api ecopa status
//	palemo-api ecopa set-status on|off
//	palemo-api ecopa link-tenant --tenant-id … --organization-id …
//	palemo-api ecopa dev-configure --ecopa-url … --client-id … (client secret from stdin; APP_ENV=development only)
//	palemo-api ecopa rotate-secrets
//
// Commands use the owner DSN (config.OwnerDatabaseURL: PALEMO_DB_OWNER_URL,
// else MIGRATE_DATABASE_URL) and record platform_audit_events with actor
// "cli". Secrets (registration code, client secret) are read from stdin
// without echo when stdin is a terminal (or piped) and are never printed or
// logged; neither are the DSNs.
//
// Owner: ecopa-core. Main's signature is fixed by the foundation.
package cli

import (
	"bufio"
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"strings"
	"time"
	"unicode"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/palemo/palemo/v2/api/internal/audit"
	ecopaconfig "github.com/palemo/palemo/v2/api/internal/ecopa/config"
	"github.com/palemo/palemo/v2/api/internal/ecopa/registration"
	"github.com/palemo/palemo/v2/api/internal/platform/config"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/secretbox"
)

// IO bundles the process streams and environment.
type IO struct {
	Stdin  io.Reader
	Stdout io.Writer
	Stderr io.Writer
	Getenv func(string) string
}

const usage = `usage: palemo-api ecopa <command> [flags]

commands:
  register --ecopa-url URL --slug SLUG [--name NAME] [--force-new --reason TEXT]
           registration code is read from stdin (no echo)
  status
  set-status on|off
  link-tenant --tenant-id UUID --organization-id ID
  dev-configure --ecopa-url URL --client-id ID [--slug SLUG] [--name NAME]
           client secret is read from stdin (no echo); APP_ENV=development only
  rotate-secrets
`

// Platform audit actions written by the CLI.
const (
	ActionRegistrationPrepared  = "ecopa.registration_prepared"
	ActionRegistrationSubmitted = "ecopa.registration_submitted"
	ActionRegistrationFailed    = "ecopa.registration_failed"
	ActionIntegrationStatusSet  = "ecopa.integration_status_set"
	ActionTenantLinked          = "ecopa.tenant_linked"
	ActionDevConfigured         = "ecopa.dev_configured"
	ActionSecretsRotated        = "ecopa.secrets_rotated" //nolint:gosec // audit action name, not a credential
)

// errUsage marks a command-line error (exit code 2).
var errUsage = errors.New("usage")

// App is one CLI invocation's dependencies (exported fields for tests).
type App struct {
	IO       IO
	Cfg      *config.Config
	Pool     *pgxpool.Pool // owner role
	Store    *ecopaconfig.Store
	Register *registration.Client

	in *bufio.Reader
}

// Main runs `ecopa <subcommand> [flags]` (args excludes "ecopa") and returns
// the process exit code: 0 ok, 1 failure, 2 usage error.
func Main(ctx context.Context, args []string, o IO) int {
	if o.Getenv == nil {
		o.Getenv = os.Getenv
	}
	if len(args) == 0 || args[0] == "-h" || args[0] == "--help" || args[0] == "help" {
		_, _ = fmt.Fprint(o.Stderr, usage)
		return 2
	}
	cfg, err := config.Load(o.Getenv)
	if err != nil {
		_, _ = fmt.Fprintln(o.Stderr, "palemo-api ecopa:", err) // never contains secret values
		return 1
	}
	dsn, err := config.OwnerDatabaseURL(o.Getenv)
	if err != nil {
		_, _ = fmt.Fprintln(o.Stderr, "palemo-api ecopa:", err)
		return 1
	}
	pc, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		_, _ = fmt.Fprintln(o.Stderr, "palemo-api ecopa: invalid owner database URL")
		return 1
	}
	pc.MaxConns = 2
	cctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	pool, err := pgxpool.NewWithConfig(cctx, pc)
	if err == nil {
		err = pool.Ping(cctx)
	}
	cancel()
	if err != nil {
		if pool != nil {
			pool.Close()
		}
		_, _ = fmt.Fprintln(o.Stderr, "palemo-api ecopa: cannot connect to the database with the owner DSN")
		return 1
	}
	defer pool.Close()
	a := &App{IO: o, Cfg: cfg, Pool: pool, Store: ecopaconfig.NewStore(pool, cfg.SecretKeys), Register: registration.New()}
	return a.Run(ctx, args)
}

// Run dispatches one command and returns the exit code.
func (a *App) Run(ctx context.Context, args []string) int {
	if a.in == nil && a.IO.Stdin != nil {
		a.in = bufio.NewReader(a.IO.Stdin)
	}
	var err error
	switch args[0] {
	case "register":
		err = a.register(ctx, args[1:])
	case "status":
		err = a.status(ctx, args[1:])
	case "set-status":
		err = a.setStatus(ctx, args[1:])
	case "link-tenant":
		err = a.linkTenant(ctx, args[1:])
	case "dev-configure":
		err = a.devConfigure(ctx, args[1:])
	case "rotate-secrets":
		err = a.rotateSecrets(ctx, args[1:])
	default:
		err = fmt.Errorf("%w: unknown command %q", errUsage, args[0])
	}
	switch {
	case err == nil:
		return 0
	case errors.Is(err, errUsage):
		_, _ = fmt.Fprintln(a.IO.Stderr, "palemo-api ecopa:", err)
		_, _ = fmt.Fprint(a.IO.Stderr, usage)
		return 2
	default:
		_, _ = fmt.Fprintln(a.IO.Stderr, "palemo-api ecopa:", err)
		return 1
	}
}

func (a *App) flags(name string) *flag.FlagSet {
	fs := flag.NewFlagSet(name, flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	return fs
}

func parse(fs *flag.FlagSet, args []string) error {
	if err := fs.Parse(args); err != nil {
		return fmt.Errorf("%w: %s", errUsage, err.Error())
	}
	return nil
}

func (a *App) printf(format string, args ...any) { _, _ = fmt.Fprintf(a.IO.Stdout, format, args...) }

// readSecret prompts on stderr and reads one line from stdin with echo off
// when stdin is a terminal. It refuses a terminal whose echo cannot be
// disabled. The value is trimmed and never echoed back.
func (a *App) readSecret(prompt string) (secretbox.Secret, error) {
	if a.in == nil {
		return secretbox.Secret{}, errors.New("stdin is not available")
	}
	if f, ok := a.IO.Stdin.(*os.File); ok {
		if st, err := f.Stat(); err == nil && st.Mode()&os.ModeCharDevice != 0 {
			restore, ok := noEcho(f)
			if !ok {
				return secretbox.Secret{}, errors.New("cannot disable terminal echo; pipe the secret through stdin instead")
			}
			defer restore()
			_, _ = fmt.Fprint(a.IO.Stderr, prompt)
		}
	}
	line, err := a.in.ReadString('\n')
	if err != nil && (!errors.Is(err, io.EOF) || line == "") {
		return secretbox.Secret{}, errors.New("no value on stdin")
	}
	v := strings.TrimSpace(line)
	if v == "" {
		return secretbox.Secret{}, errors.New("empty value on stdin")
	}
	return secretbox.NewSecret([]byte(v)), nil
}

// ecopaOrigin validates an Ecopa URL: https origin only (http only in
// development with PALEMO_ECOPA_ALLOW_INSECURE_HTTP=true, enforced by config).
func (a *App) ecopaOrigin(s string) (string, error) {
	o, ok := config.ValidOrigin(s, a.Cfg.EcopaAllowInsecureHTTP)
	if !ok || len(o) > 255 {
		return "", fmt.Errorf("%w: --ecopa-url must be an https origin without path, query or fragment", errUsage)
	}
	return o, nil
}

func (a *App) baseURL() (string, error) {
	if a.Cfg.PublicOrigin == "" {
		return "", errors.New("PALEMO_PUBLIC_ORIGIN is required (the base URL registered with Ecopa)")
	}
	if len(a.Cfg.PublicOrigin) > 255 {
		return "", errors.New("PALEMO_PUBLIC_ORIGIN is longer than 255 characters")
	}
	return a.Cfg.PublicOrigin, nil
}

func cliEvent(action string, before, after audit.Fields) audit.PlatformEvent {
	return audit.PlatformEvent{Action: action, ActorType: audit.PlatformActorCLI, Before: before, After: after}
}

// ---------------------------------------------------------------- register

func (a *App) register(ctx context.Context, args []string) error {
	fs := a.flags("register")
	ecopaURL := fs.String("ecopa-url", "", "")
	name := fs.String("name", "Palemo", "")
	slug := fs.String("slug", "", "")
	force := fs.Bool("force-new", false, "")
	reason := fs.String("reason", "", "")
	if err := parse(fs, args); err != nil {
		return err
	}
	origin, err := a.ecopaOrigin(*ecopaURL)
	if err != nil {
		return err
	}
	base, err := a.baseURL()
	if err != nil {
		return err
	}
	*name = strings.TrimSpace(*name)
	*reason = strings.TrimSpace(*reason)
	if *force && (*reason == "" || len([]rune(*reason)) > 500) {
		return fmt.Errorf("%w: --force-new requires --reason (1–500 characters), recorded in the platform audit", errUsage)
	}
	if a.Cfg.SecretKeys == nil {
		return secretbox.ErrNoKeys
	}

	cur, err := a.Store.Load(ctx, nil)
	if err != nil {
		return err
	}
	// An earlier attempt that is pending, active, on, or whose outcome is
	// unknown (verification secret kept, no status) must not be replaced
	// silently: a new submission rotates the code (409 risk, lost callback).
	blocked := cur.RegistrationStatus == ecopaconfig.RegistrationPending ||
		cur.RegistrationStatus == ecopaconfig.RegistrationActive || cur.On() ||
		(cur.RegistrationStatus == "" && cur.Has[ecopaconfig.KeyRegistrationVerification])
	if blocked && !*force {
		return fmt.Errorf("a registration already exists (registration_status=%q, integration_status=%q); reconcile with the Ecopa admin, or use --force-new --reason \"…\"",
			cur.RegistrationStatus, cur.IntegrationStatus)
	}

	secretHex := make([]byte, 32)
	if _, err := rand.Read(secretHex); err != nil {
		return fmt.Errorf("random: %w", err)
	}
	webhookSecret := secretbox.NewSecret([]byte(hex.EncodeToString(secretHex)))
	req := registration.Request{Name: *name, Slug: *slug, BaseURL: base, WebhookSecret: webhookSecret}
	if err := registration.ValidateRequest(req); err != nil {
		return fmt.Errorf("%w: %s", errUsage, err.Error())
	}

	code, err := a.readSecret("Kode Integrasi Ecopa (tidak ditampilkan): ")
	if err != nil {
		return err
	}
	if !registration.CodeRe.Match(code.Bytes()) {
		return errors.New("the registration code must be 16–128 letters or digits")
	}

	// Step 4: persist both secrets (encrypted) and the intended state in one
	// transaction BEFORE sending the request.
	err = db.InTx(ctx, a.Pool, func(tx pgx.Tx) error {
		for _, kv := range []struct{ k, v string }{
			{ecopaconfig.KeyAppName, *name}, {ecopaconfig.KeyAppSlug, *slug}, {ecopaconfig.KeyBaseURL, base},
			{ecopaconfig.KeyEcopaURL, origin}, {ecopaconfig.KeyWebhookURL, ecopaconfig.WebhookURL(base)},
			{ecopaconfig.KeyIntegrationStatus, ecopaconfig.StatusOff},
			{ecopaconfig.KeyRegistrationStatus, ""}, {ecopaconfig.KeyRegistrationRequestID, ""},
		} {
			if err := a.Store.Set(ctx, tx, kv.k, kv.v); err != nil {
				return err
			}
		}
		if err := a.Store.SetRegistrationMessage(ctx, tx, ecopaconfig.MsgRegistrationPrepared,
			"Permintaan registrasi disiapkan; menunggu respons Ecopa."); err != nil {
			return err
		}
		if err := a.Store.SetSecret(ctx, tx, ecopaconfig.KeyIntegration, webhookSecret.Bytes()); err != nil {
			return err
		}
		if err := a.Store.SetSecret(ctx, tx, ecopaconfig.KeyRegistrationVerification, code.Bytes()); err != nil {
			return err
		}
		after := audit.Fields{"app_name": *name, "app_slug": *slug, "base_url": base, "ecopa_url": origin, "force_new": *force}
		if *force {
			after["reason"] = *reason
		}
		return audit.RecordPlatform(ctx, tx, cliEvent(ActionRegistrationPrepared,
			audit.Fields{"registration_status": cur.RegistrationStatus, "integration_status": cur.IntegrationStatus}, after))
	})
	if err != nil {
		return fmt.Errorf("prepare registration: %w", err)
	}

	// Step 5: exactly one request, no automatic retry.
	res, subErr := a.Register.Submit(ctx, origin, code, req)
	if subErr != nil {
		var re *registration.Error
		if !errors.As(subErr, &re) {
			re = &registration.Error{Kind: registration.KindUnknown}
		}
		msg := re.Error()
		err := db.InTx(context.WithoutCancel(ctx), a.Pool, func(tx pgx.Tx) error {
			if err := a.Store.SetRegistrationMessage(ctx, tx, ecopaconfig.MsgRegistrationFailed, truncate(msg, 500)); err != nil {
				return err
			}
			if re.Definitive() {
				// Ecopa did not create a request: the code cannot sign a
				// callback, so the operator may retry without --force-new.
				if err := a.Store.ClearSecret(ctx, tx, ecopaconfig.KeyRegistrationVerification); err != nil {
					return err
				}
			}
			after := audit.Fields{"kind": string(re.Kind), "http_status": re.HTTPStatus, "definitive": re.Definitive()}
			if len(re.Fields) > 0 {
				after["fields"] = re.Fields
			}
			return audit.RecordPlatform(ctx, tx, cliEvent(ActionRegistrationFailed, nil, after))
		})
		if err != nil {
			return fmt.Errorf("%s (also failed to record the outcome: %w)", msg, err)
		}
		return errors.New(msg)
	}

	// Step 6.
	err = db.InTx(context.WithoutCancel(ctx), a.Pool, func(tx pgx.Tx) error {
		for _, kv := range []struct{ k, v string }{
			{ecopaconfig.KeyRegistrationRequestID, res.RequestID},
			{ecopaconfig.KeyRegistrationStatus, ecopaconfig.RegistrationPending},
		} {
			if err := a.Store.Set(ctx, tx, kv.k, kv.v); err != nil {
				return err
			}
		}
		if err := a.Store.SetRegistrationMessage(ctx, tx, ecopaconfig.MsgAwaitingApproval, "Menunggu persetujuan admin Ecopa."); err != nil {
			return err
		}
		return audit.RecordPlatform(ctx, tx, cliEvent(ActionRegistrationSubmitted, nil,
			audit.Fields{"registration_request_id": res.RequestID, "registration_status": ecopaconfig.RegistrationPending, "app_slug": *slug}))
	})
	if err != nil {
		return fmt.Errorf("the Ecopa request %s was accepted but storing it failed: %w; do NOT register again, record the id and contact the Ecopa admin", res.RequestID, err)
	}
	a.printf("registration submitted: request id %s, status pending; waiting for the Ecopa admin decision (webhook)\n", res.RequestID)
	return nil
}

func truncate(s string, n int) string {
	r := []rune(s)
	if len(r) > n {
		return string(r[:n])
	}
	return s
}

// ------------------------------------------------------------------ status

func (a *App) status(ctx context.Context, args []string) error {
	if err := parse(a.flags("status"), args); err != nil {
		return err
	}
	v, err := a.Store.Load(ctx, nil)
	if err != nil {
		return err
	}
	show := func(k, val string) {
		if val == "" {
			val = "-"
		}
		a.printf("%-26s %s\n", k, val)
	}
	show(ecopaconfig.KeyIntegrationStatus, v.IntegrationStatus)
	show(ecopaconfig.KeyRegistrationStatus, v.RegistrationStatus)
	show(ecopaconfig.KeyRegistrationRequestID, v.RegistrationRequestID)
	show(ecopaconfig.KeyRegistrationMessage, v.RegistrationMessage)
	show(ecopaconfig.KeyAppName, v.AppName)
	show(ecopaconfig.KeyAppSlug, v.AppSlug)
	show(ecopaconfig.KeyBaseURL, v.BaseURL)
	show(ecopaconfig.KeyEcopaURL, v.EcopaURL)
	show(ecopaconfig.KeyWebhookURL, v.WebhookURL)
	show(ecopaconfig.KeyRedirectURI, v.RedirectURI)
	for _, k := range ecopaconfig.SecretKeys {
		a.printf("%-26s %t\n", "has_"+k, v.Has[k])
	}
	a.printf("%-26s %t\n", "sso_ready", v.SSOReady())
	a.printf("%-26s %t\n", "reconcile_ready", v.ReconcileReady())
	keysOK := "ok"
	if err := a.Store.CheckKeys(ctx); err != nil {
		keysOK = err.Error() // names keys/ids only
	}
	a.printf("%-26s %s\n", "secret_keys", keysOK)
	return nil
}

// -------------------------------------------------------------- set-status

func (a *App) setStatus(ctx context.Context, args []string) error {
	fs := a.flags("set-status")
	if err := parse(fs, args); err != nil {
		return err
	}
	if fs.NArg() != 1 || (fs.Arg(0) != ecopaconfig.StatusOn && fs.Arg(0) != ecopaconfig.StatusOff) {
		return fmt.Errorf("%w: set-status needs exactly one argument: on or off", errUsage)
	}
	want := fs.Arg(0)
	return db.InTx(ctx, a.Pool, func(tx pgx.Tx) error {
		v, err := a.Store.Load(ctx, tx)
		if err != nil {
			return err
		}
		if want == ecopaconfig.StatusOn {
			if v.RegistrationStatus != ecopaconfig.RegistrationActive || !v.Has[ecopaconfig.KeyClientID] ||
				!v.Has[ecopaconfig.KeyClientSecret] || v.RedirectURI == "" || v.EcopaURL == "" {
				return errors.New("cannot turn the integration on: registration is not active or client credentials / redirect_uri are missing")
			}
		}
		before := v.IntegrationStatus
		if before == "" {
			before = ecopaconfig.StatusOff
		}
		if err := a.Store.Set(ctx, tx, ecopaconfig.KeyIntegrationStatus, want); err != nil {
			return err
		}
		if err := audit.RecordPlatform(ctx, tx, cliEvent(ActionIntegrationStatusSet,
			audit.Fields{"integration_status": before}, audit.Fields{"integration_status": want})); err != nil {
			return err
		}
		a.printf("integration_status: %s -> %s\n", before, want)
		return nil
	})
}

// ------------------------------------------------------------- link-tenant

func validOrgID(s string) bool {
	if s == "" || len([]rune(s)) > 255 {
		return false
	}
	for _, r := range s {
		if unicode.IsControl(r) || unicode.IsSpace(r) {
			return false
		}
	}
	return true
}

func (a *App) linkTenant(ctx context.Context, args []string) error {
	fs := a.flags("link-tenant")
	tenantArg := fs.String("tenant-id", "", "")
	orgArg := fs.String("organization-id", "", "")
	if err := parse(fs, args); err != nil {
		return err
	}
	tenantID, err := uuid.Parse(strings.TrimSpace(*tenantArg))
	if err != nil || tenantID == uuid.Nil() {
		return fmt.Errorf("%w: --tenant-id must be a UUID", errUsage)
	}
	org := strings.TrimSpace(*orgArg)
	if !validOrgID(org) {
		return fmt.Errorf("%w: --organization-id must be 1–255 characters without spaces", errUsage)
	}
	return db.InTenantTx(ctx, a.Pool, tenantID, func(tx pgx.Tx) error {
		qs := q.New(tx)
		t, err := qs.LockTenantForEcopaLink(ctx, tenantID)
		if errors.Is(err, pgx.ErrNoRows) {
			return errors.New("tenant not found")
		}
		if err != nil {
			return err
		}
		if t.EcopaOrganizationID.Valid {
			return errors.New("tenant is already linked to an Ecopa organization; linking is one-time")
		}
		other, err := qs.GlobalTenantIDByEcopaOrganization(ctx, pgTextOf(org))
		switch {
		case err == nil:
			_ = other
			return errors.New("this Ecopa organization is already linked to another tenant")
		case !errors.Is(err, pgx.ErrNoRows):
			return err
		}
		n, err := qs.LinkTenantToEcopaOrganization(ctx, q.LinkTenantToEcopaOrganizationParams{EcopaOrganizationID: pgTextOf(org), ID: tenantID})
		if err != nil {
			return err
		}
		if n != 1 {
			return errors.New("tenant changed concurrently; nothing linked")
		}
		if err := audit.RecordPlatform(ctx, tx, cliEvent(ActionTenantLinked,
			audit.Fields{"tenant_id": tenantID.String(), "ecopa_organization_id": nil},
			audit.Fields{"tenant_id": tenantID.String(), "ecopa_organization_id": org})); err != nil {
			return err
		}
		a.printf("tenant %s (%s) linked to Ecopa organization %s\n", tenantID, t.Name, org)
		return nil
	})
}

// ----------------------------------------------------------- dev-configure

func (a *App) devConfigure(ctx context.Context, args []string) error {
	fs := a.flags("dev-configure")
	ecopaURL := fs.String("ecopa-url", "", "")
	clientID := fs.String("client-id", "", "")
	slug := fs.String("slug", "palemo", "")
	name := fs.String("name", "Palemo", "")
	if err := parse(fs, args); err != nil {
		return err
	}
	if a.Cfg.Env != config.EnvDevelopment {
		return errors.New("dev-configure is only available with APP_ENV=development")
	}
	origin, err := a.ecopaOrigin(*ecopaURL)
	if err != nil && a.Cfg.EcopaAllowInsecureHTTP {
		// Development interop (local Keycloak realm): the issuer base may
		// carry a path; discovery lives under it (deploy/idp, README).
		if u, ok := config.ValidDevIssuerURL(*ecopaURL); ok && len(u) <= 255 {
			origin, err = u, nil
		}
	}
	if err != nil {
		return err
	}
	base, err := a.baseURL()
	if err != nil {
		return err
	}
	cid := strings.TrimSpace(*clientID)
	if cid == "" || len(cid) > 255 {
		return fmt.Errorf("%w: --client-id is required (≤ 255 characters)", errUsage)
	}
	if len(*slug) > 80 || !registration.SlugRe.MatchString(*slug) || strings.TrimSpace(*name) == "" || len([]rune(*name)) > 255 {
		return fmt.Errorf("%w: invalid --slug or --name", errUsage)
	}
	if a.Cfg.SecretKeys == nil {
		return secretbox.ErrNoKeys
	}
	secret, err := a.readSecret("Client secret (tidak ditampilkan): ")
	if err != nil {
		return err
	}
	redirect := ecopaconfig.CallbackURL(base)
	return db.InTx(ctx, a.Pool, func(tx pgx.Tx) error {
		for _, kv := range []struct{ k, v string }{
			{ecopaconfig.KeyAppName, strings.TrimSpace(*name)}, {ecopaconfig.KeyAppSlug, *slug},
			{ecopaconfig.KeyBaseURL, base}, {ecopaconfig.KeyEcopaURL, origin},
			{ecopaconfig.KeyWebhookURL, ecopaconfig.WebhookURL(base)}, {ecopaconfig.KeyRedirectURI, redirect},
			{ecopaconfig.KeyRegistrationStatus, ecopaconfig.RegistrationActive},
			{ecopaconfig.KeyIntegrationStatus, ecopaconfig.StatusOn},
		} {
			if err := a.Store.Set(ctx, tx, kv.k, kv.v); err != nil {
				return err
			}
		}
		if err := a.Store.SetRegistrationMessage(ctx, tx, ecopaconfig.MsgConfiguredManuallyDev,
			"Dikonfigurasi manual (dev-configure, hanya development)."); err != nil {
			return err
		}
		if err := a.Store.SetSecret(ctx, tx, ecopaconfig.KeyClientID, []byte(cid)); err != nil {
			return err
		}
		if err := a.Store.SetSecret(ctx, tx, ecopaconfig.KeyClientSecret, secret.Bytes()); err != nil {
			return err
		}
		if err := audit.RecordPlatform(ctx, tx, cliEvent(ActionDevConfigured, nil,
			audit.Fields{"ecopa_url": origin, "base_url": base, "redirect_uri": redirect, "app_slug": *slug, "integration_status": ecopaconfig.StatusOn})); err != nil {
			return err
		}
		a.printf("development integration configured: ecopa_url %s, redirect_uri %s, integration on\n", origin, redirect)
		return nil
	})
}

// ---------------------------------------------------------- rotate-secrets

func (a *App) rotateSecrets(ctx context.Context, args []string) error {
	if err := parse(a.flags("rotate-secrets"), args); err != nil {
		return err
	}
	if a.Cfg.SecretKeys == nil {
		return secretbox.ErrNoKeys
	}
	return db.InTx(ctx, a.Pool, func(tx pgx.Tx) error {
		rotated, err := a.Store.Rotate(ctx, tx)
		if err != nil {
			return err
		}
		if err := audit.RecordPlatform(ctx, tx, cliEvent(ActionSecretsRotated, nil,
			audit.Fields{"primary_key_id": a.Cfg.SecretKeys.PrimaryID(), "rotated_keys": rotated, "count": len(rotated)})); err != nil {
			return err
		}
		a.printf("re-encrypted %d secret(s) with key %s\n", len(rotated), a.Cfg.SecretKeys.PrimaryID())
		return nil
	})
}

func pgTextOf(s string) pgtype.Text { return pgtype.Text{String: s, Valid: s != ""} }
