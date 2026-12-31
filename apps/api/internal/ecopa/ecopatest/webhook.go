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

type Event struct {
	Event      string    `json:"event"`
	EventID    string    `json:"event_id"`
	OccurredAt time.Time `json:"-"`
	Subject    any       `json:"subject"`
}

func (e Event) MarshalJSON() ([]byte, error) {
	return marshalUnescaped(struct {
		Event      string `json:"event"`
		EventID    string `json:"event_id"`
		OccurredAt string `json:"occurred_at"`
		Subject    any    `json:"subject"`
	}{e.Event, e.EventID, timestamp(e.OccurredAt), e.Subject})
}

func timestamp(t time.Time) string { return t.UTC().Format("2006-01-02T15:04:05-07:00") }

func marshalUnescaped(v any) ([]byte, error) {
	var b bytes.Buffer
	e := json.NewEncoder(&b)
	e.SetEscapeHTML(false)
	if err := e.Encode(v); err != nil {
		return nil, err
	}
	return bytes.TrimSuffix(b.Bytes(), []byte("\n")), nil
}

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

func (s *Server) RegistrationApproved(requestID, appSlug, clientID, clientSecret, redirectURI string) Event {
	return s.newEvent("app.registration.approved", map[string]any{
		"registration_request_id": requestID, "app_slug": appSlug,
		"client_id": clientID, "client_secret": clientSecret, "redirect_uri": redirectURI,
	})
}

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
		"granted_at":        timestamp(s.now()),
		"revoked_at":        nil,
	}
	for k, v := range extra {
		subj[k] = v
	}
	return s.newEvent(name, subj)
}

func (s *Server) AccessGranted(id Identity) Event {
	return s.accessEvent("app.access.granted", id, nil)
}

func (s *Server) AccessRestored(id Identity) Event {
	return s.accessEvent("app.access.restored", id, nil)
}

func (s *Server) AccessRevoked(id Identity, hardDeleted bool) Event {
	extra := map[string]any{"revoked_at": timestamp(s.now())}
	if hardDeleted {
		extra["hard_deleted"] = true
	}
	return s.accessEvent("app.access.revoked", id, extra)
}

func (s *Server) userEvent(name string, id Identity, status bool) Event {
	return s.newEvent(name, map[string]any{
		"id": id.Sub, "email": id.Email, "name": id.Name, "role": id.role(), "status": status,
		"platform_admin": id.PlatformAdmin, "organization": id.Organization,
		"updated_at": timestamp(s.now()),
	})
}

func (s *Server) UserUpdated(id Identity) Event { return s.userEvent("user.updated", id, true) }

func (s *Server) UserEnabled(id Identity) Event { return s.userEvent("user.enabled", id, true) }

func (s *Server) UserDisabled(id Identity) Event { return s.userEvent("user.disabled", id, false) }

func (s *Server) UserDeleted(id Identity) Event { return s.userEvent("user.deleted", id, true) }

func (s *Server) AdminBootstrap(admins ...Identity) Event {
	list := make([]map[string]any, 0, len(admins))
	for _, a := range admins {
		list = append(list, map[string]any{
			"id": a.Sub, "name": a.Name, "email": a.Email, "role": "admin", "status": true,
			"organization": a.Organization, "updated_at": timestamp(s.now()),
		})
	}
	return s.newEvent("app.admin_bootstrap", map[string]any{"app": map[string]any{"id": 1234567890123, "slug": s.appSlug()}, "admins": list})
}

func Stale(e Event, age time.Duration) Event {
	e.OccurredAt = e.OccurredAt.Add(-age)
	e.EventID = RandomID()
	return e
}

type WebhookSender struct {
	URL    string
	Client *http.Client
}

func NewWebhookSender(url string) *WebhookSender {
	return &WebhookSender{URL: url, Client: &http.Client{
		Timeout:       15 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}
}

type Delivery struct {
	Event      string
	DeliveryID string
	Signature  string
	Body       []byte
	Status     int
	Response   []byte
}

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

type DeliveryOption func(*deliveryOpts)

func WithHeaderEvent(ev string) DeliveryOption { return func(o *deliveryOpts) { o.headerEvent = &ev } }

func WithDeliveryID(id string) DeliveryOption { return func(o *deliveryOpts) { o.deliveryID = id } }

func WithSignature(sig string) DeliveryOption { return func(o *deliveryOpts) { o.signature = &sig } }

func WithoutHeader(name string) DeliveryOption {
	return func(o *deliveryOpts) { o.omitHeaders = append(o.omitHeaders, name) }
}

func WithTamperedBody() DeliveryOption { return func(o *deliveryOpts) { o.tamper = true } }

func WithRawBody(body []byte) DeliveryOption { return func(o *deliveryOpts) { o.rawBody = body } }

func (w *WebhookSender) Send(ctx context.Context, secret string, e Event, opts ...DeliveryOption) (*Delivery, error) {
	var o deliveryOpts
	for _, f := range opts {
		f(&o)
	}
	body := o.rawBody
	if body == nil {
		var err error
		if body, err = marshalUnescaped(e); err != nil {
			return nil, err
		}
	}
	d := &Delivery{Event: e.Event, DeliveryID: o.deliveryID, Body: body, Signature: Signature(secret, body)}
	if d.DeliveryID == "" {
		d.DeliveryID = e.EventID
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

func (w *WebhookSender) Replay(ctx context.Context, prev *Delivery) (*Delivery, error) {
	d := &Delivery{Event: prev.Event, DeliveryID: prev.DeliveryID, Signature: prev.Signature, Body: prev.Body}
	headers := map[string]string{"X-Ecopa-Event": d.Event, "X-Ecopa-Delivery": d.DeliveryID}
	if d.Signature != "" {
		headers["X-Ecopa-Signature"] = d.Signature
	}
	return d, w.post(ctx, d, headers)
}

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
	req.Header.Set("Accept", "application/json")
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

func SendLogout(ctx context.Context, url, token string) (int, []byte, error) {
	form := "logout_token=" + token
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
