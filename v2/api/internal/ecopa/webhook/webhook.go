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

const (
	receiptApplied = "applied"
	receiptIgnored = "ignored"
	receiptStale   = "stale"
)

const (
	maxEventLen                   = 100
	maxDeliveryLen                = 128
	maxSignatureLen               = 128
	maxEventIDLen                 = 128
	maxSubLen                     = 255
	maxOrgIDLen                   = 255
	maxBootstrapAdminsPerDelivery = 1000
	maxReasonRunes                = 500
	maxCredentialLen              = 1024
	maxRegistrationRequestIDLen   = 128
	minEmailRunes                 = 3
	maxEmailRunes                 = 254
	maxDisplayNameRunes           = 200
	callbackPath                  = "/auth/ecopa/callback"
)

type Body struct {
	Status  string `json:"status"`
	EventID string `json:"event_id,omitempty"`
	Code    string `json:"code,omitempty"`
}

type Response struct {
	HTTPStatus int
	Body       Body
	Receipt    string
}

type Request struct {
	Event     string
	Delivery  string
	Signature string
	Body      []byte
}

type Service struct {
	DB     db.Beginner
	Config *config.Store
	Now    func() time.Time
}

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

var errRollback = errors.New("webhook: rollback")

func reject(status int, code string) Response {
	return Response{HTTPStatus: status, Body: Body{Status: StatusRejected, Code: code}}
}

func IsRegistrationEvent(event string) bool {
	return event == EventRegistrationApproved || event == EventRegistrationRejected
}

func Sign(secret, body []byte) string {
	m := hmac.New(sha256.New, secret)
	m.Write(body)
	return "sha256=" + hex.EncodeToString(m.Sum(nil))
}

func (s *Service) Handle(ctx context.Context, req Request) (Response, error) {
	if !boundedNonEmpty(req.Event, maxEventLen) || !boundedNonEmpty(req.Delivery, maxDeliveryLen) {
		return reject(http.StatusBadRequest, CodeInvalidRequest), nil
	}
	if !boundedNonEmpty(req.Signature, maxSignatureLen) {
		return reject(http.StatusUnauthorized, CodeInvalidSignature), nil
	}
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
	if !hmac.Equal([]byte(Sign(secret.Bytes(), req.Body)), []byte(req.Signature)) {
		return reject(http.StatusUnauthorized, CodeInvalidSignature), nil
	}
	var env envelope
	if isMalformedJSON(req.Body, &env) {
		return reject(http.StatusBadRequest, CodeInvalidRequest), nil
	}
	occurred, occurredAtValid := parseRFC3339(env.OccurredAt)
	if env.Event == "" || !boundedNonEmpty(env.EventID, maxEventIDLen) || !occurredAtValid ||
		len(env.Subject) == 0 || env.Subject.Kind() != '{' {
		return reject(http.StatusUnprocessableEntity, CodeInvalidPayload), nil
	}
	if env.Event != req.Event {
		return reject(http.StatusUnprocessableEntity, CodeEventMismatch), nil
	}
	ev := event{name: env.Event, id: env.EventID, delivery: req.Delivery, occurred: occurred.UTC(), subject: env.Subject}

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
		r := &run{ctx: ctx, tx: tx, ev: ev, vals: vals, cfg: s.Config, touchedTenants: map[uuid.UUID]bool{}, receivedAt: s.now()}
		out, rej, err := r.dispatch() //nolint:contextcheck
		if err != nil {
			return err
		}
		if rej != nil {
			resp = *rej
			return errRollback
		}
		var target *uuid.UUID
		if len(r.touchedTenants) == 1 {
			for t := range r.touchedTenants {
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

func LogAttrs(req Request, eventID string, resp Response, status int, d time.Duration) []slog.Attr {
	return []slog.Attr{
		slog.String("event", req.Event), slog.String("event_id", eventID), slog.String("delivery", req.Delivery),
		slog.Int("status", status), slog.String("result", resp.Receipt), slog.Duration("duration", d),
	}
}

func boundedNonEmpty(s string, n int) bool { return s != "" && len(s) <= n && utf8.ValidString(s) }

func isMalformedJSON(data []byte, v any) bool { return json.Unmarshal(data, v) != nil }

func parseRFC3339(s string) (time.Time, bool) {
	t, err := time.Parse(time.RFC3339, s)
	return t, err == nil
}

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
	ID             flexID  `json:"id"`
	Email          string  `json:"email"`
	Name           string  `json:"name"`
	PlatformAdmin  *bool   `json:"platform_admin"`
	AccountEnabled *bool   `json:"status"`
	Organization   *orgRef `json:"organization"`
}

func normEmail(s string) string {
	e := strings.ToLower(strings.TrimSpace(s))
	n := utf8.RuneCountInString(e)
	if n < minEmailRunes || n > maxEmailRunes || strings.Index(e, "@") < 1 || !utf8.ValidString(e) {
		return ""
	}
	return e
}

func normName(s string) string {
	n := strings.TrimSpace(s)
	if !utf8.ValidString(n) {
		return ""
	}
	if r := []rune(n); len(r) > maxDisplayNameRunes {
		n = strings.TrimSpace(string(r[:maxDisplayNameRunes]))
	}
	return n
}

func optText(s string) pgtype.Text { return pgtype.Text{String: s, Valid: s != ""} }
