// Package config is the repository of ecopa_config_integration (contract
// #01, ECOPA.md §9/§10): the 15 standard keys, secret keys encrypted with
// secretbox (AAD = key name). Owner after wave-5 foundation: ecopa-core.
//
// The foundation implements the read/write primitives every Ecopa package
// needs (Load, Secret, Set, SetSecret, ProfileURL); ecopa-core may
// extend it (validation helpers, rotation) without changing these
// signatures.
package config

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/secretbox"
)

// Standard keys (Ecopa standard, contract #01). No other key may be stored.
const (
	KeyIntegration              = "key_integration"                  // secret
	KeyRegistrationVerification = "registration_verification_secret" // secret
	KeyRegistrationRequestID    = "registration_request_id"
	KeyRegistrationStatus       = "registration_status"
	KeyRegistrationMessage      = "registration_message"
	KeyAppName                  = "app_name"
	KeyAppSlug                  = "app_slug"
	KeyBaseURL                  = "base_url"
	KeyEcopaURL                 = "ecopa_url"
	KeyWebhookURL               = "webhook_url"
	KeyIntegrationStatus        = "integration_status"
	KeyClientID                 = "client_id"     // secret
	KeyClientSecret             = "client_secret" // secret
	KeyRedirectURI              = "redirect_uri"
	KeyAPIToken                 = "api_token" // secret
)

// Keys is the allowlist (15 standard keys).
var Keys = []string{
	KeyIntegration, KeyRegistrationVerification, KeyRegistrationRequestID, KeyRegistrationStatus,
	KeyRegistrationMessage, KeyAppName, KeyAppSlug, KeyBaseURL, KeyEcopaURL, KeyWebhookURL,
	KeyIntegrationStatus, KeyClientID, KeyClientSecret, KeyRedirectURI, KeyAPIToken,
}

// SecretKeys are stored encrypted and never returned by any API.
var SecretKeys = []string{KeyIntegration, KeyRegistrationVerification, KeyClientID, KeyClientSecret, KeyAPIToken}

// IsSecret reports whether key is stored encrypted.
func IsSecret(key string) bool { return slices.Contains(SecretKeys, key) }

// Integration / registration status values.
const (
	StatusOn  = "on"
	StatusOff = "off"

	RegistrationPending  = "pending"
	RegistrationActive   = "active"
	RegistrationRejected = "rejected"
)

// Registration message codes (ecopa_integration_state.registration_message_code,
// openapi EcopaRegistrationMessageCode). The free-text registration_message
// stays for operators; clients localize the code.
const (
	MsgRegistrationPrepared  = "registration_prepared"
	MsgRegistrationFailed    = "registration_failed"
	MsgAwaitingApproval      = "awaiting_approval"
	MsgRegistrationRejected  = "registration_rejected"
	MsgConfiguredManuallyDev = "configured_manually_dev"
)

// Reconcile skip reasons (openapi EcopaReconcileSkipReason), in check order.
const (
	BlockerIntegrationOff          = "integration_off"
	BlockerRegistrationInactive    = "registration_inactive"
	BlockerAPITokenMissing         = "api_token_missing"
	BlockerConfigurationIncomplete = "configuration_incomplete"
)

// ErrUnknownKey means the key is not one of the 15 standard keys.
var ErrUnknownKey = errors.New("ecopa config: unknown key")

// Values are the non-secret settings plus presence flags of the secrets.
// Empty string = key absent or NULL.
type Values struct {
	RegistrationRequestID string
	RegistrationStatus    string // "" (none), pending, active, rejected
	RegistrationMessage   string
	// RegistrationMessageCode is the stable code of RegistrationMessage
	// (Msg* values; "" = none). Load does not fill it (one extra query only
	// the platform view needs): use Store.RegistrationMessageCode.
	RegistrationMessageCode string
	AppName                 string
	AppSlug                 string
	BaseURL                 string
	EcopaURL                string
	WebhookURL              string
	IntegrationStatus       string // on | off ("" = off)
	RedirectURI             string
	// Has reports which secret keys have a (non-empty) stored value.
	Has map[string]bool
}

// On reports integration_status = on.
func (v Values) On() bool { return v.IntegrationStatus == StatusOn }

// SSOReady reports: integration on, registration active (or configured with
// dev-configure), client id/secret and redirect URI present.
func (v Values) SSOReady() bool {
	return v.On() && v.Has[KeyClientID] && v.Has[KeyClientSecret] && v.RedirectURI != "" && v.EcopaURL != ""
}

// ReconcileReady reports the §11 prerequisites (integration on, registration active,
// api_token present).
func (v Values) ReconcileReady() bool {
	return v.On() && v.RegistrationStatus == RegistrationActive && v.Has[KeyAPIToken] && v.EcopaURL != "" && v.AppSlug != ""
}

// ReconcileBlocker returns the first unmet §11 prerequisite (a Blocker*
// value), or "" when ReconcileReady.
func (v Values) ReconcileBlocker() string {
	switch {
	case !v.On():
		return BlockerIntegrationOff
	case v.RegistrationStatus != RegistrationActive:
		return BlockerRegistrationInactive
	case !v.Has[KeyAPIToken]:
		return BlockerAPITokenMissing
	case v.EcopaURL == "" || v.AppSlug == "":
		return BlockerConfigurationIncomplete
	}
	return ""
}

// Store reads and writes ecopa_config_integration. Safe for concurrent use.
type Store struct {
	db   q.DBTX // pool (reads, single writes); pass a tx to the *Tx methods
	keys *secretbox.Keyring
}

// NewStore returns a store on db (normally the runtime pool) with the
// master keyring (nil when PALEMO_SECRET_KEYS is unset: secrets cannot be
// read or written, everything else works).
func NewStore(db q.DBTX, keys *secretbox.Keyring) *Store { return &Store{db: db, keys: keys} }

// Keyring returns the master keyring (may be nil).
func (s *Store) Keyring() *secretbox.Keyring { return s.keys }

func (s *Store) on(db q.DBTX) q.DBTX {
	if db != nil {
		return db
	}
	return s.db
}

// Load returns all non-secret values and the secret presence flags. db nil
// = the store's pool; pass a tx to read inside a transaction.
func (s *Store) Load(ctx context.Context, db q.DBTX) (Values, error) {
	rows, err := q.New(s.on(db)).GlobalListEcopaConfig(ctx)
	if err != nil {
		return Values{}, fmt.Errorf("ecopa config: load: %w", err)
	}
	v := Values{Has: map[string]bool{}}
	for _, r := range rows {
		val := ""
		if r.Value.Valid {
			val = r.Value.String
		}
		if IsSecret(r.Name) {
			v.Has[r.Name] = val != ""
			continue
		}
		switch r.Name {
		case KeyRegistrationRequestID:
			v.RegistrationRequestID = val
		case KeyRegistrationStatus:
			v.RegistrationStatus = val
		case KeyRegistrationMessage:
			v.RegistrationMessage = val
		case KeyAppName:
			v.AppName = val
		case KeyAppSlug:
			v.AppSlug = val
		case KeyBaseURL:
			v.BaseURL = val
		case KeyEcopaURL:
			v.EcopaURL = val
		case KeyWebhookURL:
			v.WebhookURL = val
		case KeyIntegrationStatus:
			v.IntegrationStatus = val
		case KeyRedirectURI:
			v.RedirectURI = val
		}
	}
	return v, nil
}

// Secret decrypts a secret key. ok=false when absent/empty.
func (s *Store) Secret(ctx context.Context, db q.DBTX, key string) (secretbox.Secret, bool, error) {
	if !IsSecret(key) {
		return secretbox.Secret{}, false, fmt.Errorf("%w: %s is not a secret key", ErrUnknownKey, key)
	}
	rows, err := q.New(s.on(db)).GlobalListEcopaConfig(ctx)
	if err != nil {
		return secretbox.Secret{}, false, fmt.Errorf("ecopa config: load: %w", err)
	}
	for _, r := range rows {
		if r.Name != key || !r.Value.Valid || r.Value.String == "" {
			continue
		}
		sec, err := s.keys.Open(key, r.Value.String)
		if err != nil {
			return secretbox.Secret{}, false, fmt.Errorf("ecopa config: decrypt %s: %w", key, err)
		}
		return sec, true, nil
	}
	return secretbox.Secret{}, false, nil
}

// Set stores a non-secret key (value "" stores NULL).
func (s *Store) Set(ctx context.Context, db q.DBTX, key, value string) error {
	if !slices.Contains(Keys, key) {
		return fmt.Errorf("%w: %s", ErrUnknownKey, key)
	}
	if IsSecret(key) {
		return fmt.Errorf("ecopa config: %s is secret: use SetSecret", key)
	}
	return q.New(s.on(db)).GlobalUpsertEcopaConfig(ctx, q.GlobalUpsertEcopaConfigParams{
		Name: key, Value: pgtype.Text{String: value, Valid: value != ""}})
}

// SetSecret encrypts and stores a secret key. Empty plaintext stores NULL.
func (s *Store) SetSecret(ctx context.Context, db q.DBTX, key string, plaintext []byte) error {
	if !IsSecret(key) {
		return fmt.Errorf("%w: %s is not a secret key", ErrUnknownKey, key)
	}
	val := pgtype.Text{}
	if len(plaintext) > 0 {
		sealed, err := s.keys.Seal(key, plaintext)
		if err != nil {
			return fmt.Errorf("ecopa config: encrypt %s: %w", key, err)
		}
		val = pgtype.Text{String: sealed, Valid: true}
	}
	return q.New(s.on(db)).GlobalUpsertEcopaConfig(ctx, q.GlobalUpsertEcopaConfigParams{Name: key, Value: val})
}

// ProfileURL is Deps.EcopaProfileURL: {ecopa_url}/profile/edit when the
// integration is on; ok=false otherwise (or on a read error, logged by the
// caller's request log as a null link — never fails /me).
func (s *Store) ProfileURL(ctx context.Context) (string, bool) {
	v, err := s.Load(ctx, nil)
	if err != nil || !v.On() || v.EcopaURL == "" {
		return "", false
	}
	return strings.TrimSuffix(v.EcopaURL, "/") + "/profile/edit", true
}

// CheckKeys fails when encrypted values exist but cannot be opened by the
// configured keyring (ECOPA.md §9: startup fails without keys): no keyring,
// a value sealed with a key id that is not configured, or a value that is
// not in the sealed format. Called by main at startup. Errors name the key,
// never the value.
func (s *Store) CheckKeys(ctx context.Context) error {
	rows, err := q.New(s.db).GlobalListEcopaConfig(ctx)
	if err != nil {
		return fmt.Errorf("ecopa config: load: %w", err)
	}
	configured := s.keys.IDs()
	for _, r := range rows {
		if !IsSecret(r.Name) || !r.Value.Valid || r.Value.String == "" {
			continue
		}
		if s.keys == nil {
			return errors.New("ecopa config: encrypted secrets exist but PALEMO_SECRET_KEYS is not set")
		}
		id, ok := secretbox.KeyID(r.Value.String)
		if !ok {
			return fmt.Errorf("ecopa config: %s is not an encrypted value", r.Name)
		}
		if !slices.Contains(configured, id) {
			return fmt.Errorf("ecopa config: %s is sealed with key id %q, which is not in PALEMO_SECRET_KEYS", r.Name, id)
		}
	}
	return nil
}

// Rotate re-encrypts every stored secret that is not sealed with the
// primary key (ECOPA.md §9, `ecopa rotate-secrets`). Run it inside a
// transaction (db = tx) so a failure leaves every value unchanged. It
// returns the names of the re-encrypted keys (never values).
func (s *Store) Rotate(ctx context.Context, db q.DBTX) ([]string, error) {
	if s.keys == nil {
		return nil, secretbox.ErrNoKeys
	}
	qs := q.New(s.on(db))
	rows, err := qs.GlobalListEcopaConfig(ctx)
	if err != nil {
		return nil, fmt.Errorf("ecopa config: load: %w", err)
	}
	primary := s.keys.PrimaryID()
	var rotated []string
	for _, r := range rows {
		if !IsSecret(r.Name) || !r.Value.Valid || r.Value.String == "" {
			continue
		}
		if id, ok := secretbox.KeyID(r.Value.String); ok && id == primary {
			continue
		}
		sec, err := s.keys.Open(r.Name, r.Value.String)
		if err != nil {
			return nil, fmt.Errorf("ecopa config: decrypt %s: %w", r.Name, err)
		}
		sealed, err := s.keys.Seal(r.Name, sec.Bytes())
		if err != nil {
			return nil, fmt.Errorf("ecopa config: encrypt %s: %w", r.Name, err)
		}
		if err := qs.GlobalUpsertEcopaConfig(ctx, q.GlobalUpsertEcopaConfigParams{
			Name: r.Name, Value: pgtype.Text{String: sealed, Valid: true}}); err != nil {
			return nil, fmt.Errorf("ecopa config: store %s: %w", r.Name, err)
		}
		rotated = append(rotated, r.Name)
	}
	return rotated, nil
}

// ClearSecret stores NULL for a secret key (e.g. the registration
// verification secret after its retention window). It does not need the
// keyring.
func (s *Store) ClearSecret(ctx context.Context, db q.DBTX, key string) error {
	if !IsSecret(key) {
		return fmt.Errorf("%w: %s is not a secret key", ErrUnknownKey, key)
	}
	return q.New(s.on(db)).GlobalUpsertEcopaConfig(ctx, q.GlobalUpsertEcopaConfigParams{Name: key})
}

// Final reports whether the registration status is final (active or
// rejected): the point after which the verification secret's 7-day
// retention starts (ECOPA.md §4 step 6, E9).
func (v Values) Final() bool {
	return v.RegistrationStatus == RegistrationActive || v.RegistrationStatus == RegistrationRejected
}

// CallbackURL is the SSO redirect URI Ecopa derives from base_url
// ({base_url}/auth/ecopa/callback).
func CallbackURL(baseURL string) string {
	return strings.TrimSuffix(baseURL, "/") + "/auth/ecopa/callback"
}

// WebhookURL is the webhook endpoint derived from base_url.
func WebhookURL(baseURL string) string { return strings.TrimSuffix(baseURL, "/") + "/webhooks/ecopa" }

// SetRegistrationMessage stores registration_message and its stable code
// (ecopa_integration_state, 000028) together; call it with the same tx as
// the registration status change. message "" and code "" store NULL.
func (s *Store) SetRegistrationMessage(ctx context.Context, db q.DBTX, code, message string) error {
	if err := s.Set(ctx, db, KeyRegistrationMessage, message); err != nil {
		return err
	}
	return q.New(s.on(db)).GlobalSetEcopaRegistrationMessageCode(ctx, pgtype.Text{String: code, Valid: code != ""})
}

// RegistrationMessageCode returns the stored code of registration_message
// ("" when none). db nil = the store's pool.
func (s *Store) RegistrationMessageCode(ctx context.Context, db q.DBTX) (string, error) {
	c, err := q.New(s.on(db)).GlobalGetEcopaRegistrationMessageCode(ctx)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("ecopa config: load registration message code: %w", err)
	}
	return c.String, nil
}
