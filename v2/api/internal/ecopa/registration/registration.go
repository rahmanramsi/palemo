package registration

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptrace"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"github.com/palemo/palemo/v2/api/internal/platform/secretbox"
)

const Path = "/api/app-registration-requests"

const Timeout = 15 * time.Second

const maxResponse = 64 << 10

var (
	SlugRe   = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)
	CodeRe   = regexp.MustCompile(`^[A-Za-z0-9]{16,128}$`)
	secretRe = regexp.MustCompile(`^[0-9a-f]{64}$`)
	idRe     = regexp.MustCompile(`^[A-Za-z0-9_-]{1,128}$`)
	fieldRe  = regexp.MustCompile(`^[A-Za-z0-9_.]{1,64}$`)
)

type Request struct {
	Name          string
	Slug          string
	BaseURL       string
	WebhookSecret secretbox.Secret
}

type Result struct {
	RequestID string
	Status    string
}

type Kind string

const (
	KindUnauthorized Kind = "unauthorized"
	KindConflict     Kind = "conflict"
	KindValidation   Kind = "validation"
	KindRateLimited  Kind = "rate_limited"
	KindUnavailable  Kind = "unavailable"
	KindRejected     Kind = "rejected"
	KindUnreachable  Kind = "unreachable"
	KindUnknown      Kind = "unknown"
)

type Error struct {
	Kind       Kind
	HTTPStatus int
	Fields     []string
}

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
	case KindUnreachable:
		return "Ecopa tidak terjangkau: tidak ada permintaan yang terkirim; periksa URL Ecopa, DNS, dan TLS, lalu coba lagi"
	case KindRejected:
		return fmt.Sprintf("registrasi ditolak (HTTP %d): periksa URL Ecopa dan data registrasi", e.HTTPStatus)
	default:
		if e.HTTPStatus != 0 {
			return fmt.Sprintf("status registrasi tidak diketahui (HTTP %d): jangan kirim ulang; hubungi admin Ecopa untuk memeriksa permintaan pending", e.HTTPStatus)
		}
		return "status registrasi tidak diketahui (timeout/koneksi gagal): jangan kirim ulang; hubungi admin Ecopa untuk memeriksa permintaan pending"
	}
}

type Client struct {
	HTTP *http.Client
}

func New() *Client { return &Client{HTTP: NewHTTPClient(Timeout)} }

func NewHTTPClient(timeout time.Duration) *http.Client {
	return &http.Client{
		Timeout: timeout,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
}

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
	var connected atomic.Bool
	traced := httptrace.WithClientTrace(ctx, &httptrace.ClientTrace{
		GotConn: func(httptrace.GotConnInfo) { connected.Store(true) },
	})
	req, err := http.NewRequestWithContext(traced, http.MethodPost, strings.TrimSuffix(ecopaURL, "/")+Path, bytes.NewReader(body))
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
	if nothingWasSent := err != nil && !connected.Load(); nothingWasSent {
		return Result{}, &Error{Kind: KindUnreachable}
	}
	if err != nil {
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
	default:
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
