package ecopatest

import (
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"time"
)

// RegistrationMode selects how POST /api/app-registration-requests answers.
type RegistrationMode int

// Modes (status codes and bodies follow the standard's "Handle
// registration errors").
const (
	RegAccepted        RegistrationMode = iota // 202 {"data":{"id":…,"status":"pending"}} (after validation)
	RegUnauthorized                            // 401 {"message":"Unauthenticated."}
	RegConflict                                // 409 pending request already uses the slug
	RegUnprocessable                           // 422 Laravel validation shape (field webhook_secret)
	RegTooManyRequests                         // 429
	RegUnavailable                             // 503 "Application registration is unavailable."
	RegTimeout                                 // never answers until the client gives up (or SetRegistrationDelay elapses)
	RegDropConnection                          // accepts the request then closes the connection (response lost)
)

// RegistrationRequest is what the fake received. Values are kept so tests
// can sign the approval callback (Token = Integration Code) and
// operational webhooks (WebhookSecret = key_integration).
type RegistrationRequest struct {
	Token         string // X-Ecopa-Registration-Token
	Name          string
	Slug          string
	BaseURL       string
	WebhookSecret string
	ContentType   string
	ID            int64 // data.id answered (0 unless 202)
	Status        int
}

// SetRegistrationMode selects the next answers.
func (s *Server) SetRegistrationMode(m RegistrationMode) { s.mu.Lock(); s.regMode = m; s.mu.Unlock() }

// SetRegistrationDelay bounds RegTimeout (0 → hang until the client
// cancels or the fake closes).
func (s *Server) SetRegistrationDelay(d time.Duration) { s.mu.Lock(); s.regDelay = d; s.mu.Unlock() }

// RegistrationRequests returns every received request (secrets included —
// test use only).
func (s *Server) RegistrationRequests() []RegistrationRequest {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]RegistrationRequest(nil), s.regRequests...)
}

var (
	slugRE   = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)
	secretRE = regexp.MustCompile(`^[0-9a-f]{64}$`)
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
		if hj, ok := w.(http.Hijacker); ok {
			if conn, _, err := hj.Hijack(); err == nil {
				_ = conn.Close()
				return
			}
		}
		panic(http.ErrAbortHandler)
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

	// RegAccepted: validate like Ecopa.
	if rec.Token == "" || (code != "" && rec.Token != code) {
		record(http.StatusUnauthorized, 0)
		writeJSON(w, http.StatusUnauthorized, map[string]string{"message": "Unauthenticated."})
		return
	}
	switch {
	case in.Name == "" || len(in.Name) > 255:
		record(http.StatusUnprocessableEntity, 0)
		writeJSON(w, http.StatusUnprocessableEntity, validationError("name", "The name field is required."))
		return
	case !slugRE.MatchString(in.Slug) || len(in.Slug) > 80:
		record(http.StatusUnprocessableEntity, 0)
		writeJSON(w, http.StatusUnprocessableEntity, validationError("slug", "The slug field format is invalid."))
		return
	case Origin(in.BaseURL) == "" || Origin(in.BaseURL) != in.BaseURL || len(in.BaseURL) > 255:
		record(http.StatusUnprocessableEntity, 0)
		writeJSON(w, http.StatusUnprocessableEntity, validationError("base_url", "The base url field must be a valid URL."))
		return
	case !secretRE.MatchString(in.WebhookSecret):
		record(http.StatusUnprocessableEntity, 0)
		writeJSON(w, http.StatusUnprocessableEntity, validationError("webhook_secret", "The webhook secret field format is invalid."))
		return
	}
	s.mu.Lock()
	id := s.nextRegID
	s.nextRegID++
	s.mu.Unlock()
	record(http.StatusAccepted, id)
	writeJSON(w, http.StatusAccepted, map[string]any{"data": map[string]any{"id": id, "status": "pending"}})
}

func validationError(field, msg string) map[string]any {
	return map[string]any{"message": msg, "errors": map[string][]string{field: {msg}}}
}

// RegistrationRequestID formats a data.id the way the approval callback
// carries it (a string).
func RegistrationRequestID(id int64) string { return strconv.FormatInt(id, 10) }
