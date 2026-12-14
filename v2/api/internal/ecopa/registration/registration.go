// Package registration is the Ecopa self-registration client (contract
// #02/#04, ECOPA.md §4): POST {ecopa_url}/api/app-registration-requests with
// the registration code in X-Ecopa-Registration-Token.
//
// Transport rules: total timeout 15 s, redirects are never followed, and a
// request is never retried automatically (Ecopa rotates the code after it
// creates a request, so a replay after a lost response is unsafe). Error
// values carry only the HTTP status, a classification and validation field
// NAMES — never the code, the webhook secret, the request body or response
// values. Used by the `palemo-api ecopa register` CLI.
//
// Owner: ecopa-core.
package registration

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/palemo/palemo/v2/api/internal/platform/secretbox"
)

// Path is the Ecopa registration endpoint (relative to the Ecopa origin).
const Path = "/api/app-registration-requests"

// Timeout is the total timeout of one registration request.
const Timeout = 15 * time.Second

// maxResponse bounds how much of a response body is read.
const maxResponse = 64 << 10

// Field limits from the standard (contract #04).
var (
	SlugRe   = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)
	CodeRe   = regexp.MustCompile(`^[A-Za-z0-9]{16,128}$`)
	secretRe = regexp.MustCompile(`^[0-9a-f]{64}$`)
	idRe     = regexp.MustCompile(`^[A-Za-z0-9_-]{1,128}$`)
	fieldRe  = regexp.MustCompile(`^[A-Za-z0-9_.]{1,64}$`)
)

// Request is one registration submission.
type Request struct {
	Name          string
	Slug          string
	BaseURL       string           // origin only
	WebhookSecret secretbox.Secret // 64 lowercase hex characters (key_integration)
}

// Result is a 202 Accepted response.
type Result struct {
	RequestID string // data.id as a decimal/opaque string
	Status    string // data.status ("pending")
}

// Kind classifies a failed submission (ECOPA.md §4 step 7).
type Kind string

const (
	// KindUnauthorized (401): code missing, invalid or already rotated.
	KindUnauthorized Kind = "unauthorized"
	// KindConflict (409): an active or pending request already uses the slug.
	KindConflict Kind = "conflict"
	// KindValidation (422): fields failed validation (Fields lists names).
	KindValidation Kind = "validation"
	// KindRateLimited (429): stop, do not retry automatically.
	KindRateLimited Kind = "rate_limited"
	// KindUnavailable (503): Ecopa has no registration code yet.
	KindUnavailable Kind = "unavailable"
	// KindRejected: another 4xx; the request was not created.
	KindRejected Kind = "rejected"
	// KindUnknown: timeout, transport error, redirect, 5xx other than 503
	// or an unreadable 2xx — the request MAY have been created.
	KindUnknown Kind = "unknown"
)

// Error is a failed submission. Its message never contains secrets.
type Error struct {
	Kind       Kind
	HTTPStatus int      // 0 for transport errors
	Fields     []string // KindValidation: invalid field names (sorted, no values)
}

// Definitive reports whether Ecopa certainly did NOT create a request, so
// the operator may submit again (with a new code where needed).
func (e *Error) Definitive() bool { return e.Kind != KindUnknown }

func (e *Error) Error() string {
	switch e.Kind {
	case KindUnauthorized:
		return "registrasi ditolak (401): kode registrasi tidak ada, tidak valid, atau sudah dirotasi; minta kode terbaru dari admin Ecopa"
	case KindConflict:
		return "registrasi ditolak (409): slug sudah dipakai aplikasi aktif atau permintaan pending; rekonsiliasi dengan admin Ecopa, jangan kirim ulang"
	case KindValidation:
		if len(e.Fields) == 0 {
			return "registrasi ditolak (422): validasi gagal; perbaiki data lalu kirim lagi"
		}
		return "registrasi ditolak (422): field tidak valid: " + strings.Join(e.Fields, ", ")
	case KindRateLimited:
		return "registrasi ditolak (429): terlalu banyak permintaan; berhenti dan coba lagi nanti secara manual"
	case KindUnavailable:
		return "registrasi tidak tersedia (503): admin Ecopa harus membuat kode registrasi terlebih dahulu"
	case KindRejected:
		return fmt.Sprintf("registrasi ditolak (HTTP %d): periksa URL Ecopa dan data registrasi", e.HTTPStatus)
	default:
		if e.HTTPStatus != 0 {
			return fmt.Sprintf("status registrasi tidak diketahui (HTTP %d): jangan kirim ulang; hubungi admin Ecopa untuk memeriksa permintaan pending", e.HTTPStatus)
		}
		return "status registrasi tidak diketahui (timeout/koneksi gagal): jangan kirim ulang; hubungi admin Ecopa untuk memeriksa permintaan pending"
	}
}

// Client submits registration requests.
type Client struct {
	HTTP *http.Client
}

// New returns a client with the standard transport rules (15 s total
// timeout, redirects refused, no retries).
func New() *Client { return &Client{HTTP: NewHTTPClient(Timeout)} }

// NewHTTPClient returns an http.Client that never follows redirects.
func NewHTTPClient(timeout time.Duration) *http.Client {
	return &http.Client{
		Timeout: timeout,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse // the 3xx itself is returned (→ KindUnknown)
		},
	}
}

// ValidateRequest checks the request fields against the standard.
func ValidateRequest(r Request) error {
	switch {
	case strings.TrimSpace(r.Name) == "" || len([]rune(r.Name)) > 255:
		return errors.New("name wajib diisi, maksimal 255 karakter")
	case len(r.Slug) > 80 || !SlugRe.MatchString(r.Slug):
		return errors.New("slug harus huruf kecil/angka dengan tanda hubung tunggal, maksimal 80 karakter")
	case r.BaseURL == "" || len(r.BaseURL) > 255:
		return errors.New("base_url wajib diisi, maksimal 255 karakter")
	case !secretRe.Match(r.WebhookSecret.Bytes()):
		return errors.New("webhook secret harus 64 karakter hex huruf kecil")
	}
	return nil
}

// Submit sends exactly one registration request. ecopaURL is the validated
// Ecopa origin; code is the operator-entered registration code.
func (c *Client) Submit(ctx context.Context, ecopaURL string, code secretbox.Secret, r Request) (Result, error) {
	if err := ValidateRequest(r); err != nil {
		return Result{}, err
	}
	if !CodeRe.Match(code.Bytes()) {
		return Result{}, errors.New("kode registrasi harus 16–128 karakter huruf/angka")
	}
	body, err := json.Marshal(struct {
		Name          string `json:"name"`
		Slug          string `json:"slug"`
		BaseURL       string `json:"base_url"`
		WebhookSecret string `json:"webhook_secret"`
	}{r.Name, r.Slug, r.BaseURL, string(r.WebhookSecret.Bytes())})
	if err != nil {
		return Result{}, errors.New("registrasi: gagal menyusun request")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimSuffix(ecopaURL, "/")+Path, bytes.NewReader(body))
	if err != nil {
		return Result{}, errors.New("registrasi: URL Ecopa tidak valid")
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "Palemo/2 ecopa-registration")
	req.Header.Set("X-Ecopa-Registration-Token", string(code.Bytes()))

	hc := c.HTTP
	if hc == nil {
		hc = NewHTTPClient(Timeout)
	}
	resp, err := hc.Do(req)
	if err != nil {
		// Transport error or timeout: the request may have reached Ecopa.
		// The error text is not included (it may embed the URL; never the code).
		return Result{}, &Error{Kind: KindUnknown}
	}
	defer func() { _ = resp.Body.Close() }()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, maxResponse))

	switch st := resp.StatusCode; {
	case st == http.StatusAccepted || st == http.StatusOK || st == http.StatusCreated:
		res, ok := parseAccepted(raw)
		if !ok {
			return Result{}, &Error{Kind: KindUnknown, HTTPStatus: st}
		}
		return res, nil
	case st == http.StatusUnauthorized:
		return Result{}, &Error{Kind: KindUnauthorized, HTTPStatus: st}
	case st == http.StatusConflict:
		return Result{}, &Error{Kind: KindConflict, HTTPStatus: st}
	case st == http.StatusUnprocessableEntity:
		return Result{}, &Error{Kind: KindValidation, HTTPStatus: st, Fields: fieldNames(raw)}
	case st == http.StatusTooManyRequests:
		return Result{}, &Error{Kind: KindRateLimited, HTTPStatus: st}
	case st == http.StatusServiceUnavailable:
		return Result{}, &Error{Kind: KindUnavailable, HTTPStatus: st}
	case st >= 400 && st < 500:
		return Result{}, &Error{Kind: KindRejected, HTTPStatus: st}
	default: // 1xx/3xx/5xx/other 2xx
		return Result{}, &Error{Kind: KindUnknown, HTTPStatus: st}
	}
}

func parseAccepted(raw []byte) (Result, bool) {
	var env struct {
		Data struct {
			ID     json.RawMessage `json:"id"`
			Status string          `json:"status"`
		} `json:"data"`
	}
	if err := json.Unmarshal(raw, &env); err != nil || len(env.Data.ID) == 0 {
		return Result{}, false
	}
	var id string
	var n json.Number
	dec := json.NewDecoder(bytes.NewReader(env.Data.ID))
	dec.UseNumber()
	var v any
	if err := dec.Decode(&v); err != nil {
		return Result{}, false
	}
	switch x := v.(type) {
	case json.Number:
		n = x
		if _, err := strconv.ParseUint(n.String(), 10, 64); err != nil {
			return Result{}, false
		}
		id = n.String()
	case string:
		id = x
	default:
		return Result{}, false
	}
	if !idRe.MatchString(id) {
		return Result{}, false
	}
	st := env.Data.Status
	if st == "" {
		st = "pending"
	}
	if len(st) > 32 {
		return Result{}, false
	}
	return Result{RequestID: id, Status: st}, true
}

// fieldNames returns the validation field names of a Laravel-style 422 body
// ({"errors": {"field": [...]}}): names only, sanitized, at most 20.
func fieldNames(raw []byte) []string {
	var env struct {
		Errors map[string]json.RawMessage `json:"errors"`
	}
	if json.Unmarshal(raw, &env) != nil {
		return nil
	}
	out := make([]string, 0, len(env.Errors))
	for k := range env.Errors {
		if fieldRe.MatchString(k) {
			out = append(out, k)
		}
	}
	slices.Sort(out)
	if len(out) > 20 {
		out = out[:20]
	}
	return out
}
