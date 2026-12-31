package config

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/secretbox"
)

const (
	KeyIntegration              = "key_integration"
	KeyRegistrationVerification = "registration_verification_secret"
	KeyRegistrationRequestID    = "registration_request_id"
	KeyRegistrationStatus       = "registration_status"
	KeyRegistrationMessage      = "registration_message"
	KeyAppName                  = "app_name"
	KeyAppSlug                  = "app_slug"
	KeyBaseURL                  = "base_url"
	KeyEcopaURL                 = "ecopa_url"
	KeyWebhookURL               = "webhook_url"
	KeyIntegrationStatus        = "integration_status"
	KeyClientID                 = "client_id"
	KeyClientSecret             = "client_secret"
	KeyRedirectURI              = "redirect_uri"
	KeyAPIToken                 = "api_token"
)

var Keys = []string{
	KeyIntegration, KeyRegistrationVerification, KeyRegistrationRequestID, KeyRegistrationStatus,
	KeyRegistrationMessage, KeyAppName, KeyAppSlug, KeyBaseURL, KeyEcopaURL, KeyWebhookURL,
	KeyIntegrationStatus, KeyClientID, KeyClientSecret, KeyRedirectURI, KeyAPIToken,
}

var SecretKeys = []string{KeyIntegration, KeyRegistrationVerification, KeyClientID, KeyClientSecret, KeyAPIToken}

func IsSecret(key string) bool { return slices.Contains(SecretKeys, key) }

const (
	StatusOn  = "on"
	StatusOff = "off"

	RegistrationPending  = "pending"
	RegistrationActive   = "active"
	RegistrationRejected = "rejected"
)

const (
	MsgRegistrationPrepared  = "registration_prepared"
	MsgRegistrationFailed    = "registration_failed"
	MsgAwaitingApproval      = "awaiting_approval"
	MsgRegistrationRejected  = "registration_rejected"
	MsgConfiguredManuallyDev = "configured_manually_dev"
)

const (
	BlockerIntegrationOff          = "integration_off"
	BlockerRegistrationInactive    = "registration_inactive"
	BlockerAPITokenMissing         = "api_token_missing"
	BlockerConfigurationIncomplete = "configuration_incomplete"
)

var ErrUnknownKey = errors.New("ecopa config: unknown key")

type Values struct {
	RegistrationRequestID   string
	RegistrationStatus      string
	RegistrationMessage     string
	RegistrationMessageCode string
	AppName                 string
	AppSlug                 string
	BaseURL                 string
	EcopaURL                string
	WebhookURL              string
	IntegrationStatus       string
	RedirectURI             string
	Has                     map[string]bool
}

func (v Values) On() bool { return v.IntegrationStatus == StatusOn }

func (v Values) SSOReady() bool {
	return v.On() && v.Has[KeyClientID] && v.Has[KeyClientSecret] && v.RedirectURI != "" && v.EcopaURL != ""
}

func (v Values) ReconcileReady() bool {
	return v.On() && v.RegistrationStatus == RegistrationActive && v.Has[KeyAPIToken] && v.EcopaURL != "" && v.AppSlug != ""
}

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

type Store struct {
	db   q.DBTX
	keys *secretbox.Keyring
}

func NewStore(db q.DBTX, keys *secretbox.Keyring) *Store { return &Store{db: db, keys: keys} }

func (s *Store) Keyring() *secretbox.Keyring { return s.keys }

func (s *Store) on(db q.DBTX) q.DBTX {
	if db != nil {
		return db
	}
	return s.db
}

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

func (s *Store) ProfileURL(ctx context.Context, db q.DBTX) (string, bool) {
	v, err := s.Load(ctx, db)
	if err != nil || !v.On() || v.EcopaURL == "" {
		return "", false
	}
	return strings.TrimSuffix(v.EcopaURL, "/") + "/profile/edit", true
}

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

func (s *Store) ClearSecret(ctx context.Context, db q.DBTX, key string) error {
	if !IsSecret(key) {
		return fmt.Errorf("%w: %s is not a secret key", ErrUnknownKey, key)
	}
	return q.New(s.on(db)).GlobalUpsertEcopaConfig(ctx, q.GlobalUpsertEcopaConfigParams{Name: key})
}

func (v Values) Final() bool {
	return v.RegistrationStatus == RegistrationActive || v.RegistrationStatus == RegistrationRejected
}

func (v Values) RegistrationOutcomeUnknown() bool {
	return v.RegistrationStatus == "" && v.RegistrationRequestID == "" && !v.On() && v.Has[KeyRegistrationVerification]
}

type Snapshot struct {
	values      map[string]pgtype.Text
	messageCode string
}

func (s *Store) Snapshot(ctx context.Context, db q.DBTX) (Snapshot, error) {
	rows, err := q.New(s.on(db)).GlobalListEcopaConfig(ctx)
	if err != nil {
		return Snapshot{}, fmt.Errorf("ecopa config: snapshot: %w", err)
	}
	code, err := s.RegistrationMessageCode(ctx, db)
	if err != nil {
		return Snapshot{}, err
	}
	snap := Snapshot{values: make(map[string]pgtype.Text, len(rows)), messageCode: code}
	for _, r := range rows {
		snap.values[r.Name] = r.Value
	}
	return snap, nil
}

func (s *Store) Restore(ctx context.Context, db q.DBTX, snap Snapshot) error {
	qs := q.New(s.on(db))
	for _, key := range Keys {
		if err := qs.GlobalUpsertEcopaConfig(ctx, q.GlobalUpsertEcopaConfigParams{Name: key, Value: snap.values[key]}); err != nil {
			return fmt.Errorf("ecopa config: restore %s: %w", key, err)
		}
	}
	return qs.GlobalSetEcopaRegistrationMessageCode(ctx, pgtype.Text{String: snap.messageCode, Valid: snap.messageCode != ""})
}

func CallbackURL(baseURL string) string {
	return strings.TrimSuffix(baseURL, "/") + "/auth/ecopa/callback"
}

func WebhookURL(baseURL string) string { return strings.TrimSuffix(baseURL, "/") + "/webhooks/ecopa" }

func (s *Store) SetRegistrationMessage(ctx context.Context, db q.DBTX, code, message string) error {
	if err := s.Set(ctx, db, KeyRegistrationMessage, message); err != nil {
		return err
	}
	return q.New(s.on(db)).GlobalSetEcopaRegistrationMessageCode(ctx, pgtype.Text{String: code, Valid: code != ""})
}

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
