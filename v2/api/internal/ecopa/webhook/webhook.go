// Package webhook handles POST /webhooks/ecopa (contract #03, ECOPA.md §4
// callbacks and §7): HMAC over the raw body before parsing, idempotent
// receipts, synchronous per-tenant effects in one transaction, session
// revocation. Owner: ecopa-events (HTTP entry:
// handlers.EcopaRootHandlers.EcopaWebhook in handlers/ecopa_events_root.go).
//
// Transaction shape (one transaction per delivery):
//
//	pg_advisory_xact_lock(event_id)   concurrent deliveries of one event serialize
//	receipt exists?                   → 200 duplicate, no effect
//	load config, check slug / registration state
//	apply effects per tenant          set_config('app.tenant_id', t, true) first
//	INSERT receipt ON CONFLICT DO NOTHING (final status; no UPDATE grant)
//	                                  no row → rollback, 200 duplicate
//	commit                            → 200 applied
//
// Every error that is not a permanent rejection (database, decrypt,
// deadline) is returned to the caller, which answers 503 so Ecopa retries;
// never 4xx (standard: "Never return 4xx for a temporary dependency
// failure"). The signed body and secrets are never logged.
package webhook

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/ecopa/config"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

// Event names (Ecopa child app integration standard).
const (
	EventRegistrationApproved = "app.registration.approved"
	EventRegistrationRejected = "app.registration.rejected"
	EventAdminBootstrap       = "app.admin_bootstrap"
	EventAccessGranted        = "app.access.granted"
	EventAccessRestored       = "app.access.restored"
	EventAccessRevoked        = "app.access.revoked"
	EventUserUpdated          = "user.updated"
	EventUserEnabled          = "user.enabled"
	EventUserDisabled         = "user.disabled"
	EventUserDeleted          = "user.deleted"
)

// Result statuses and codes (EcopaWebhookResult).
const (
	StatusApplied   = "applied"
	StatusDuplicate = "duplicate"
	StatusRejected  = "rejected"

	CodeRegistrationActivated = "registration_activated"
	CodeRegistrationRejected  = "registration_rejected"
	CodeInvalidRequest        = "invalid_request"
	CodeInvalidSignature      = "invalid_signature"
	CodeRegistrationMismatch  = "registration_mismatch"
	CodeEventMismatch         = "event_mismatch"
	CodeAppSlugMismatch       = "app_slug_mismatch"
	CodeRedirectURIMismatch   = "redirect_uri_mismatch"
	CodeInvalidPayload        = "invalid_payload"
)

// Receipt statuses (ecopa_webhook_receipts.status).
const (
	receiptApplied = "applied"
	receiptIgnored = "ignored"
	receiptStale   = "stale"
)

// Limits.
const (
	maxEventLen      = 100
	maxDeliveryLen   = 128
	maxSignatureLen  = 128
	maxEventIDLen    = 128
	maxSubLen        = 255
	maxOrgIDLen      = 255
	maxAdmins        = 1000 // app.admin_bootstrap snapshot entries per delivery
	maxReasonRunes   = 500
	maxCredentialLen = 1024
	callbackPath     = "/auth/ecopa/callback"
)

// Body is the JSON response (EcopaWebhookResult).
type Body struct {
	Status  string `json:"status"`
	EventID string `json:"event_id,omitempty"`
	Code    string `json:"code,omitempty"`
}

// Response is the outcome of one delivery: HTTP status and JSON body.
type Response struct {
	HTTPStatus int
	Body       Body
	// Receipt is the stored receipt status ("" for rejections/duplicates);
	// for logs only.
	Receipt string
}

// Request is one delivery: the three required headers and the raw body.
type Request struct {
	Event     string // X-Ecopa-Event
	Delivery  string // X-Ecopa-Delivery
	Signature string // X-Ecopa-Signature
	Body      []byte
}

// Service processes webhook deliveries. Safe for concurrent use.
type Service struct {
	DB     db.Beginner // runtime pool (palemo_app)
	Config *config.Store
	Now    func() time.Time
}

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

// errRollback aborts the transaction without being an error for the caller.
var errRollback = errors.New("webhook: rollback")

func reject(status int, code string) Response {
	return Response{HTTPStatus: status, Body: Body{Status: StatusRejected, Code: code}}
}

// IsRegistrationEvent reports whether event is verified with the
// registration verification secret (else key_integration).
func IsRegistrationEvent(event string) bool {
	return event == EventRegistrationApproved || event == EventRegistrationRejected
}

// Sign returns the X-Ecopa-Signature value for body (tests and fakes).
func Sign(secret, body []byte) string {
	m := hmac.New(sha256.New, secret)
	m.Write(body)
	return "sha256=" + hex.EncodeToString(m.Sum(nil))
}

// Handle processes one delivery. A non-nil error is transient (answer 503);
// otherwise Response is final.
func (s *Service) Handle(ctx context.Context, req Request) (Response, error) {
	// 1. Required headers.
	if !boundedNonEmpty(req.Event, maxEventLen) || !boundedNonEmpty(req.Delivery, maxDeliveryLen) {
		return reject(http.StatusBadRequest, CodeInvalidRequest), nil
	}
	// Missing or oversized signature is an authentication failure (ECOPA.md
	// §17 #1, contract: 401 invalid_signature), not a malformed request.
	if !boundedNonEmpty(req.Signature, maxSignatureLen) {
		return reject(http.StatusUnauthorized, CodeInvalidSignature), nil
	}
	// 2. Secret chosen from the header event (checked against the body after verification).
	key := config.KeyIntegration
	if IsRegistrationEvent(req.Event) {
		key = config.KeyRegistrationVerification
	}
	if s.Config == nil {
		return reject(http.StatusUnauthorized, CodeInvalidSignature), nil
	}
	secret, ok, err := s.Config.Secret(ctx, nil, key)
	if err != nil {
		return Response{}, fmt.Errorf("webhook: load secret: %w", err)
	}
	if !ok {
		return reject(http.StatusUnauthorized, CodeInvalidSignature), nil
	}
	// 3. Constant-time HMAC over the raw body, before any parsing.
	if !hmac.Equal([]byte(Sign(secret.Bytes(), req.Body)), []byte(req.Signature)) {
		return reject(http.StatusUnauthorized, CodeInvalidSignature), nil
	}
	// 4. Envelope.
	var env envelope
	if err := json.Unmarshal(req.Body, &env); err != nil {
		return reject(http.StatusBadRequest, CodeInvalidRequest), nil //nolint:nilerr // malformed payload is a 4xx rejection, not a server error
	}
	occurred, perr := time.Parse(time.RFC3339, env.OccurredAt)
	if env.Event == "" || !boundedNonEmpty(env.EventID, maxEventIDLen) || perr != nil ||
		len(env.Subject) == 0 || env.Subject.Kind() != '{' {
		return reject(http.StatusUnprocessableEntity, CodeInvalidPayload), nil //nolint:nilerr // malformed payload is a 4xx rejection, not a server error
	}
	if env.Event != req.Event {
		return reject(http.StatusUnprocessableEntity, CodeEventMismatch), nil
	}
	ev := event{name: env.Event, id: env.EventID, delivery: req.Delivery, occurred: occurred.UTC(), subject: env.Subject}

	// 5. One transaction.
	var resp Response
	err = db.InTx(ctx, s.DB, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := qq.GlobalEcopaEventLock(ctx, ev.id); err != nil {
			return err
		}
		dup, err := qq.GlobalEcopaReceiptExists(ctx, ev.id)
		if err != nil {
			return err
		}
		if dup {
			resp = Response{HTTPStatus: http.StatusOK, Body: Body{Status: StatusDuplicate, EventID: ev.id}}
			return errRollback
		}
		vals, err := s.Config.Load(ctx, tx)
		if err != nil {
			return err
		}
		r := &run{ctx: ctx, tx: tx, ev: ev, vals: vals, cfg: s.Config, tenants: map[uuid.UUID]bool{}, now: s.now()}
		out, rej, err := r.dispatch() //nolint:contextcheck // run carries the request ctx (r.ctx)
		if err != nil {
			return err
		}
		if rej != nil {
			resp = *rej
			return errRollback
		}
		var target *uuid.UUID
		if len(r.tenants) == 1 {
			for t := range r.tenants {
				target = &t
			}
		}
		_, err = qq.GlobalEcopaInsertReceipt(ctx, q.GlobalEcopaInsertReceiptParams{
			EventID: ev.id, Event: ev.name, DeliveryID: ev.delivery,
			OccurredAt:     pgtype.Timestamptz{Time: ev.occurred, Valid: true},
			TargetTenantID: target, Status: out.status,
			Code: pgtype.Text{String: out.code, Valid: out.code != ""},
		})
		if errors.Is(err, pgx.ErrNoRows) {
			resp = Response{HTTPStatus: http.StatusOK, Body: Body{Status: StatusDuplicate, EventID: ev.id}}
			return errRollback
		}
		if err != nil {
			return err
		}
		resp = Response{HTTPStatus: http.StatusOK, Receipt: out.status,
			Body: Body{Status: StatusApplied, EventID: ev.id, Code: out.code}}
		return nil
	})
	if err != nil && !errors.Is(err, errRollback) {
		return Response{}, err
	}
	return resp, nil
}

// LogAttrs are the only attributes logged for a delivery (§7 step 6).
func LogAttrs(req Request, eventID string, resp Response, status int, d time.Duration) []slog.Attr {
	return []slog.Attr{
		slog.String("event", req.Event), slog.String("event_id", eventID), slog.String("delivery", req.Delivery),
		slog.Int("status", status), slog.String("result", resp.Receipt), slog.Duration("duration", d),
	}
}

func boundedNonEmpty(s string, n int) bool { return s != "" && len(s) <= n && utf8.ValidString(s) }

// ---------------------------------------------------------------------------
// Payload types (json/v2; unknown members ignored for forward compatibility).
// ---------------------------------------------------------------------------

type envelope struct {
	Event      string         `json:"event"`
	EventID    string         `json:"event_id"`
	OccurredAt string         `json:"occurred_at"`
	Subject    jsontext.Value `json:"subject"`
}

type event struct {
	name, id, delivery string
	occurred           time.Time
	subject            jsontext.Value
}

// flexID accepts an Ecopa id as a JSON string or an integer number (the
// standard's examples use both: "user_id": "123", "user": {"id": 123}).
type flexID string

func (f *flexID) UnmarshalJSON(b []byte) error {
	switch {
	case len(b) == 0:
		return errors.New("empty id")
	case string(b) == "null":
		*f = ""
	case b[0] == '"':
		var s string
		if err := json.Unmarshal(b, &s); err != nil {
			return err
		}
		*f = flexID(strings.TrimSpace(s))
	default:
		for _, c := range b {
			if c < '0' || c > '9' {
				return errors.New("id must be a string or an integer")
			}
		}
		*f = flexID(b)
	}
	return nil
}

func (f flexID) valid(n int) bool { return f != "" && len(f) <= n && utf8.ValidString(string(f)) }

type orgRef struct {
	ID flexID `json:"id"`
}

type appRef struct {
	Slug string `json:"slug"`
}

type userRef struct {
	ID           flexID  `json:"id"`
	Name         string  `json:"name"`
	Email        string  `json:"email"`
	Organization *orgRef `json:"organization"`
}

type registrationSubject struct {
	RegistrationRequestID flexID `json:"registration_request_id"`
	AppSlug               string `json:"app_slug"`
	ClientID              string `json:"client_id"`
	ClientSecret          string `json:"client_secret"`
	RedirectURI           string `json:"redirect_uri"`
	Reason                string `json:"reason"`
}

type opSubject struct {
	App *appRef `json:"app"`
}

type bootstrapSubject struct {
	Admins []userRef `json:"admins"`
}

type accessSubject struct {
	UserID       flexID   `json:"user_id"`
	User         *userRef `json:"user"`
	Organization *orgRef  `json:"organization"`
}

type userSubject struct {
	ID            flexID `json:"id"`
	Email         string `json:"email"`
	Name          string `json:"name"`
	PlatformAdmin *bool  `json:"platform_admin"`
	// Status is the account state snapshot (false = disabled in Ecopa).
	Status       *bool   `json:"status"`
	Organization *orgRef `json:"organization"`
}

// normEmail returns the normalized email or "" when it would fail the users CHECK.
func normEmail(s string) string {
	e := strings.ToLower(strings.TrimSpace(s))
	n := utf8.RuneCountInString(e)
	if n < 3 || n > 320 || strings.Index(e, "@") < 1 || !utf8.ValidString(e) {
		return ""
	}
	return e
}

// normName trims and bounds a display name (≤ 200 runes); "" when empty.
func normName(s string) string {
	n := strings.TrimSpace(s)
	if !utf8.ValidString(n) {
		return ""
	}
	if r := []rune(n); len(r) > 200 {
		n = strings.TrimSpace(string(r[:200]))
	}
	return n
}

func optText(s string) pgtype.Text { return pgtype.Text{String: s, Valid: s != ""} }
