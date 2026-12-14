package ecopatest

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"time"
)

// Event is a webhook envelope. Subject is marshalled as given.
type Event struct {
	Event      string    `json:"event"`
	EventID    string    `json:"event_id"`
	OccurredAt time.Time `json:"-"`
	Subject    any       `json:"subject"`
}

// MarshalJSON renders occurred_at like Ecopa ("2026-08-30T10:10:00+00:00").
func (e Event) MarshalJSON() ([]byte, error) {
	return json.Marshal(struct {
		Event      string `json:"event"`
		EventID    string `json:"event_id"`
		OccurredAt string `json:"occurred_at"`
		Subject    any    `json:"subject"`
	}{e.Event, e.EventID, e.OccurredAt.UTC().Format("2006-01-02T15:04:05-07:00"), e.Subject})
}

// Signature is "sha256=" + lowercase hex HMAC-SHA256(secret, raw body).
func Signature(secret string, body []byte) string {
	m := hmac.New(sha256.New, []byte(secret))
	m.Write(body)
	return "sha256=" + hex.EncodeToString(m.Sum(nil))
}

func (s *Server) newEvent(name string, subject any) Event {
	return Event{Event: name, EventID: RandomID(), OccurredAt: s.now(), Subject: subject}
}

func appObject(slug string) map[string]any {
	return map[string]any{"id": 1234567890123, "code": slug, "slug": slug, "name": "Palemo"}
}

// RegistrationApproved builds app.registration.approved (sign it with the
// Integration Code). Subject.registration_request_id is a string.
func (s *Server) RegistrationApproved(requestID, appSlug, clientID, clientSecret, redirectURI string) Event {
	return s.newEvent("app.registration.approved", map[string]any{
		"registration_request_id": requestID, "app_slug": appSlug,
		"client_id": clientID, "client_secret": clientSecret, "redirect_uri": redirectURI,
	})
}

// RegistrationRejected builds app.registration.rejected.
func (s *Server) RegistrationRejected(requestID, appSlug, reason string) Event {
	return s.newEvent("app.registration.rejected", map[string]any{
		"registration_request_id": requestID, "app_slug": appSlug, "reason": reason,
	})
}

func (s *Server) appSlug() string { s.mu.Lock(); defer s.mu.Unlock(); return s.o.AppSlug }

func (s *Server) accessEvent(name string, id Identity, extra map[string]any) Event {
	subj := map[string]any{
		"app_assignment_id": 1234567890125,
		"website_id":        1234567890123,
		"user_id":           id.Sub,
		"ecopa_role":        id.role(),
		"app":               appObject(s.appSlug()),
		"user":              map[string]any{"id": jsonUserID(id.Sub), "name": id.Name, "email": id.Email},
		"organization":      id.Organization,
		"granted_at":        s.now().UTC().Format(time.RFC3339),
		"revoked_at":        nil,
	}
	for k, v := range extra {
		subj[k] = v
	}
	return s.newEvent(name, subj)
}

// AccessGranted builds app.access.granted for the configured app.
func (s *Server) AccessGranted(id Identity) Event {
	return s.accessEvent("app.access.granted", id, nil)
}

// AccessRestored builds app.access.restored.
func (s *Server) AccessRestored(id Identity) Event {
	return s.accessEvent("app.access.restored", id, nil)
}

// AccessRevoked builds app.access.revoked (hardDeleted adds
// "hard_deleted": true).
func (s *Server) AccessRevoked(id Identity, hardDeleted bool) Event {
	extra := map[string]any{"revoked_at": s.now().UTC().Format(time.RFC3339)}
	if hardDeleted {
		extra["hard_deleted"] = true
	}
	return s.accessEvent("app.access.revoked", id, extra)
}

func (s *Server) userEvent(name string, id Identity, status bool) Event {
	return s.newEvent(name, map[string]any{
		"id": id.Sub, "email": id.Email, "name": id.Name, "role": id.role(), "status": status,
		"platform_admin": id.PlatformAdmin, "organization": id.Organization,
		"updated_at": s.now().UTC().Format(time.RFC3339),
	})
}

// UserUpdated builds user.updated (carries platform_admin).
func (s *Server) UserUpdated(id Identity) Event { return s.userEvent("user.updated", id, true) }

// UserEnabled builds user.enabled.
func (s *Server) UserEnabled(id Identity) Event { return s.userEvent("user.enabled", id, true) }

// UserDisabled builds user.disabled.
func (s *Server) UserDisabled(id Identity) Event { return s.userEvent("user.disabled", id, false) }

// UserDeleted builds user.deleted.
func (s *Server) UserDeleted(id Identity) Event { return s.userEvent("user.deleted", id, false) }

// AdminBootstrap builds app.admin_bootstrap with admins[].organization.
func (s *Server) AdminBootstrap(admins ...Identity) Event {
	list := make([]map[string]any, 0, len(admins))
	for _, a := range admins {
		list = append(list, map[string]any{
			"id": a.Sub, "name": a.Name, "email": a.Email, "role": "admin", "status": true,
			"organization": a.Organization, "updated_at": s.now().UTC().Format(time.RFC3339),
		})
	}
	return s.newEvent("app.admin_bootstrap", map[string]any{"app": map[string]any{"id": 1234567890123, "slug": s.appSlug()}, "admins": list})
}

// Stale returns a copy of e with occurred_at moved back by age and a new
// event_id (an older event delivered late).
func Stale(e Event, age time.Duration) Event {
	e.OccurredAt = e.OccurredAt.Add(-age)
	e.EventID = RandomID()
	return e
}

// ---- sender ----

// WebhookSender posts signed deliveries to Palemo's POST /webhooks/ecopa
// exactly as Ecopa does (no redirects followed, 15 s timeout).
type WebhookSender struct {
	URL    string // e.g. palemo.URL + "/webhooks/ecopa"
	Client *http.Client
}

// NewWebhookSender returns a sender for url.
func NewWebhookSender(url string) *WebhookSender {
	return &WebhookSender{URL: url, Client: &http.Client{
		Timeout:       15 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}
}

// Delivery is one HTTP attempt and its answer.
type Delivery struct {
	Event      string // X-Ecopa-Event sent
	DeliveryID string // X-Ecopa-Delivery sent
	Signature  string // X-Ecopa-Signature sent ("" when omitted)
	Body       []byte // raw signed body sent
	Status     int
	Response   []byte
}

// ResponseJSON decodes the response body.
func (d *Delivery) ResponseJSON() map[string]any {
	var m map[string]any
	_ = json.Unmarshal(d.Response, &m)
	return m
}

type deliveryOpts struct {
	headerEvent *string
	deliveryID  string
	signature   *string
	omitHeaders []string
	tamper      bool
	rawBody     []byte
}

// DeliveryOption alters one delivery.
type DeliveryOption func(*deliveryOpts)

// WithHeaderEvent sends a different X-Ecopa-Event than the body (mismatch).
func WithHeaderEvent(ev string) DeliveryOption { return func(o *deliveryOpts) { o.headerEvent = &ev } }

// WithDeliveryID sets X-Ecopa-Delivery (default random).
func WithDeliveryID(id string) DeliveryOption { return func(o *deliveryOpts) { o.deliveryID = id } }

// WithSignature sends sig verbatim instead of the computed one.
func WithSignature(sig string) DeliveryOption { return func(o *deliveryOpts) { o.signature = &sig } }

// WithoutHeader omits one of X-Ecopa-Event / X-Ecopa-Delivery /
// X-Ecopa-Signature.
func WithoutHeader(name string) DeliveryOption {
	return func(o *deliveryOpts) { o.omitHeaders = append(o.omitHeaders, name) }
}

// WithTamperedBody changes one byte of the body after signing.
func WithTamperedBody() DeliveryOption { return func(o *deliveryOpts) { o.tamper = true } }

// WithRawBody sends body instead of the marshalled event (oversized or
// malformed payloads); it is signed with the given secret.
func WithRawBody(body []byte) DeliveryOption { return func(o *deliveryOpts) { o.rawBody = body } }

// Send signs e with secret (registration events: the Integration Code;
// operational events: key_integration) and posts it.
func (w *WebhookSender) Send(ctx context.Context, secret string, e Event, opts ...DeliveryOption) (*Delivery, error) {
	var o deliveryOpts
	for _, f := range opts {
		f(&o)
	}
	body := o.rawBody
	if body == nil {
		var err error
		if body, err = json.Marshal(e); err != nil {
			return nil, err
		}
	}
	d := &Delivery{Event: e.Event, DeliveryID: o.deliveryID, Body: body, Signature: Signature(secret, body)}
	if d.DeliveryID == "" {
		d.DeliveryID = RandomID()
	}
	if o.headerEvent != nil {
		d.Event = *o.headerEvent
	}
	if o.signature != nil {
		d.Signature = *o.signature
	}
	if o.tamper {
		b := append([]byte(nil), body...)
		if i := bytes.LastIndexByte(b, '"'); i > 0 {
			b[i-1] ^= 0x01
		} else {
			b[len(b)/2] ^= 0x01
		}
		d.Body = b
	}
	headers := map[string]string{"X-Ecopa-Event": d.Event, "X-Ecopa-Delivery": d.DeliveryID, "X-Ecopa-Signature": d.Signature}
	for _, h := range o.omitHeaders {
		delete(headers, http.CanonicalHeaderKey(h))
		if strings.EqualFold(h, "X-Ecopa-Signature") {
			d.Signature = ""
		}
	}
	return d, w.post(ctx, d, headers)
}

// Replay re-sends exactly the same bytes and headers (Ecopa retry with the
// same event_id; or an attacker replaying a captured delivery).
func (w *WebhookSender) Replay(ctx context.Context, prev *Delivery) (*Delivery, error) {
	d := &Delivery{Event: prev.Event, DeliveryID: prev.DeliveryID, Signature: prev.Signature, Body: prev.Body}
	headers := map[string]string{"X-Ecopa-Event": d.Event, "X-Ecopa-Delivery": d.DeliveryID}
	if d.Signature != "" {
		headers["X-Ecopa-Signature"] = d.Signature
	}
	return d, w.post(ctx, d, headers)
}

// SendReversed delivers events last-to-first (out-of-order retries).
func (w *WebhookSender) SendReversed(ctx context.Context, secret string, events ...Event) ([]*Delivery, error) {
	out := make([]*Delivery, 0, len(events))
	for i := len(events) - 1; i >= 0; i-- {
		d, err := w.Send(ctx, secret, events[i])
		if err != nil {
			return out, err
		}
		out = append(out, d)
	}
	return out, nil
}

// SendConcurrently delivers the same signed event n times in parallel
// (concurrent duplicates; exactly one must take effect).
func (w *WebhookSender) SendConcurrently(ctx context.Context, secret string, e Event, n int) ([]*Delivery, error) {
	type res struct {
		d   *Delivery
		err error
	}
	ch := make(chan res, n)
	for range n {
		go func() {
			d, err := w.Send(ctx, secret, e)
			ch <- res{d, err}
		}()
	}
	out := make([]*Delivery, 0, n)
	var first error
	for range n {
		r := <-ch
		if r.err != nil && first == nil {
			first = r.err
		}
		if r.d != nil {
			out = append(out, r.d)
		}
	}
	return out, first
}

func (w *WebhookSender) post(ctx context.Context, d *Delivery, headers map[string]string) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, w.URL, bytes.NewReader(d.Body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "Ecopa-Webhook/1.0")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	c := w.Client
	if c == nil {
		c = NewWebhookSender(w.URL).Client
	}
	resp, err := c.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	d.Status = resp.StatusCode
	d.Response, _ = io.ReadAll(io.LimitReader(resp.Body, 64<<10))
	return nil
}

// SendLogout posts a back-channel logout token to url
// (application/x-www-form-urlencoded logout_token=…) like Ecopa.
func SendLogout(ctx context.Context, url, token string) (int, []byte, error) {
	form := "logout_token=" + token // JWT chars are URL-safe
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, strings.NewReader(form))
	if err != nil {
		return 0, nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	c := &http.Client{Timeout: 10 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := c.Do(req)
	if err != nil {
		return 0, nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
	return resp.StatusCode, b, nil
}
