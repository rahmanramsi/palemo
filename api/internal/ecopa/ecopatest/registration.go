package ecopatest

import (
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
)

type RegistrationMode int

const (
	RegAccepted RegistrationMode = iota
	RegUnauthorized
	RegConflict
	RegUnprocessable
	RegTooManyRequests
	RegUnavailable
	RegTimeout
	RegDropConnection
	RegResponseLost
)

type RegistrationRequest struct {
	Token         string
	Name          string
	Slug          string
	BaseURL       string
	WebhookSecret string
	ContentType   string
	ID            int64
	Status        int

	open bool
}

func (s *Server) SetRegistrationMode(m RegistrationMode) { s.mu.Lock(); s.regMode = m; s.mu.Unlock() }

func (s *Server) SetRegistrationDelay(d time.Duration) { s.mu.Lock(); s.regDelay = d; s.mu.Unlock() }

func (s *Server) RegistrationRequests() []RegistrationRequest {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]RegistrationRequest(nil), s.regRequests...)
}

var (
	slugRE   = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)
	secretRE = regexp.MustCompile(`^[0-9a-fA-F]{64}$`)
)

func (s *Server) handleRegistration(w http.ResponseWriter, r *http.Request) {
	body, _ := io.ReadAll(io.LimitReader(r.Body, 64<<10))
	var in struct {
		Name          string `json:"name"`
		Slug          string `json:"slug"`
		BaseURL       string `json:"base_url"`
		WebhookSecret string `json:"webhook_secret"`
	}
	_ = json.Unmarshal(body, &in)
	rec := RegistrationRequest{Token: r.Header.Get("X-Ecopa-Registration-Token"), Name: in.Name, Slug: in.Slug,
		BaseURL: in.BaseURL, WebhookSecret: in.WebhookSecret, ContentType: r.Header.Get("Content-Type")}

	s.mu.Lock()
	s.counts.registration++
	mode, delay, code := s.regMode, s.regDelay, s.o.RegistrationCode
	s.mu.Unlock()
	record := func(status int, id int64) {
		rec.Status, rec.ID = status, id
		s.mu.Lock()
		s.regRequests = append(s.regRequests, rec)
		s.mu.Unlock()
	}

	switch mode {
	case RegTimeout:
		record(0, 0)
		var after <-chan time.Time
		if delay > 0 {
			t := time.NewTimer(delay)
			defer t.Stop()
			after = t.C
		}
		select {
		case <-r.Context().Done():
		case <-s.closing:
		case <-after:
		}
		writeJSON(w, http.StatusGatewayTimeout, map[string]string{"message": "Gateway Timeout"})
		return
	case RegDropConnection:
		record(0, 0)
		dropConnection(w)
		return
	case RegUnauthorized:
		record(http.StatusUnauthorized, 0)
		writeJSON(w, http.StatusUnauthorized, map[string]string{"message": "Unauthenticated."})
		return
	case RegConflict:
		record(http.StatusConflict, 0)
		writeJSON(w, http.StatusConflict, map[string]string{"message": "A pending registration request already uses this slug."})
		return
	case RegUnprocessable:
		record(http.StatusUnprocessableEntity, 0)
		writeJSON(w, http.StatusUnprocessableEntity, validationError("webhook_secret", "The webhook secret field format is invalid."))
		return
	case RegTooManyRequests:
		record(http.StatusTooManyRequests, 0)
		w.Header().Set("Retry-After", "60")
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"message": "Too Many Attempts."})
		return
	case RegUnavailable:
		record(http.StatusServiceUnavailable, 0)
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Application registration is unavailable."})
		return
	}

	name, slug, baseURL := strings.TrimSpace(in.Name), strings.ToLower(strings.TrimSpace(in.Slug)), strings.TrimRight(strings.TrimSpace(in.BaseURL), "/")
	rec.Name, rec.Slug, rec.BaseURL = name, slug, baseURL
	invalid := func(field, msg string) {
		record(http.StatusUnprocessableEntity, 0)
		writeJSON(w, http.StatusUnprocessableEntity, validationError(field, msg))
	}
	switch {
	case name == "" || len([]rune(name)) > 255:
		invalid("name", "The name field is required.")
		return
	case !slugRE.MatchString(slug) || len(slug) > 80:
		invalid("slug", "The slug field format is invalid.")
		return
	case Origin(baseURL) == "" || len(baseURL) > 255:
		invalid("base_url", "The base url field must be a valid URL.")
		return
	case !secretRE.MatchString(in.WebhookSecret):
		invalid("webhook_secret", "The webhook secret field format is invalid.")
		return
	}
	if rec.Token == "" || (code != "" && rec.Token != code) {
		record(http.StatusUnauthorized, 0)
		writeJSON(w, http.StatusUnauthorized, map[string]string{"message": "Unauthenticated."})
		return
	}

	s.mu.Lock()
	var pending *RegistrationRequest
	for i := range s.regRequests {
		if s.regRequests[i].Slug == slug && s.regRequests[i].open {
			pending = &s.regRequests[i]
		}
	}
	taken := s.registeredSlugs[slug]
	identical := pending != nil && pending.Token == rec.Token && pending.Name == name && pending.BaseURL == baseURL &&
		pending.WebhookSecret == rec.WebhookSecret
	id := s.nextRegID
	switch {
	case identical:
		id = pending.ID
	case pending == nil && !taken:
		s.nextRegID++
		rec.open = true
		if s.o.RegistrationCode != "" {
			s.o.RegistrationCode = strings.ToUpper(randomHex(16))
		}
	}
	s.mu.Unlock()

	switch {
	case identical:
		record(http.StatusOK, id)
		writeJSON(w, http.StatusOK, map[string]any{"data": map[string]any{"id": id, "status": "pending"}})
	case taken:
		record(http.StatusConflict, 0)
		writeJSON(w, http.StatusConflict, map[string]string{"message": "An active application already uses this slug."})
	case pending != nil:
		record(http.StatusConflict, 0)
		writeJSON(w, http.StatusConflict, map[string]string{"message": "A pending registration request already uses this slug."})
	case mode == RegResponseLost:
		record(http.StatusAccepted, id)
		dropConnection(w)
	default:
		record(http.StatusAccepted, id)
		writeJSON(w, http.StatusAccepted, map[string]any{"data": map[string]any{"id": id, "status": "pending"}})
	}
}

func dropConnection(w http.ResponseWriter) {
	if hj, ok := w.(http.Hijacker); ok {
		if conn, _, err := hj.Hijack(); err == nil {
			_ = conn.Close()
			return
		}
	}
	panic(http.ErrAbortHandler)
}

func (s *Server) CurrentRegistrationCode() string { return s.Options().RegistrationCode }

type Decision struct {
	SigningSecret string
	WebhookSecret string
	Event         Event
}

func (s *Server) decide(id int64, approve bool) (RegistrationRequest, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.regRequests {
		if req := &s.regRequests[i]; req.ID == id && req.open {
			req.open = false
			if approve {
				if s.registeredSlugs == nil {
					s.registeredSlugs = map[string]bool{}
				}
				s.registeredSlugs[req.Slug] = true
			}
			return *req, true
		}
	}
	return RegistrationRequest{}, false
}

func (s *Server) ApproveRegistration(id int64) (Decision, bool) {
	req, ok := s.decide(id, true)
	if !ok {
		return Decision{}, false
	}
	clientID, clientSecret, redirectURI := "pct"+randomHex(20), randomHex(30), req.BaseURL+"/auth/ecopa/callback"
	s.SetClient(clientID, clientSecret, redirectURI)
	s.mu.Lock()
	s.o.AppSlug = req.Slug
	s.mu.Unlock()
	return Decision{SigningSecret: req.Token, WebhookSecret: req.WebhookSecret,
		Event: s.RegistrationApproved(RegistrationRequestID(id), req.Slug, clientID, clientSecret, redirectURI)}, true
}

func (s *Server) RejectRegistration(id int64, reason string) (Decision, bool) {
	req, ok := s.decide(id, false)
	if !ok {
		return Decision{}, false
	}
	return Decision{SigningSecret: req.Token, WebhookSecret: req.WebhookSecret,
		Event: s.RegistrationRejected(RegistrationRequestID(id), req.Slug, reason)}, true
}

func (s *Server) AfterApproval(owners ...Identity) []Event {
	events := make([]Event, 0, len(owners)+1)
	for _, o := range owners {
		events = append(events, s.AccessGranted(o))
	}
	return append(events, s.AdminBootstrap(owners...))
}

func validationError(field, msg string) map[string]any {
	return map[string]any{"message": msg, "errors": map[string][]string{field: {msg}}}
}

func RegistrationRequestID(id int64) string { return strconv.FormatInt(id, 10) }
