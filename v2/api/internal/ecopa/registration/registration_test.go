package registration

import (
	"context"
	"errors"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/palemo/palemo/v2/api/internal/platform/secretbox"
)

const (
	testCode   = "8F4A2C1D7E9B0A1B2C3D4E5F60718293"
	testSecret = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
)

func req() Request {
	return Request{Name: "Palemo", Slug: "palemo", BaseURL: "https://palemo.example", WebhookSecret: secretbox.NewSecret([]byte(testSecret))}
}

func TestSubmitAccepted(t *testing.T) {
	var gotToken, gotBody string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != Path || r.Method != http.MethodPost {
			t.Errorf("unexpected %s %s", r.Method, r.URL.Path)
		}
		gotToken = r.Header.Get("X-Ecopa-Registration-Token")
		b, _ := io.ReadAll(r.Body)
		gotBody = string(b)
		w.WriteHeader(http.StatusAccepted)
		_, _ = io.WriteString(w, `{"data":{"id":1234567890123,"status":"pending"}}`)
	}))
	defer srv.Close()
	res, err := New().Submit(context.Background(), srv.URL, secretbox.NewSecret([]byte(testCode)), req())
	if err != nil {
		t.Fatal(err)
	}
	if res.RequestID != "1234567890123" || res.Status != "pending" {
		t.Fatalf("result %+v", res)
	}
	if gotToken != testCode || strings.Contains(gotBody, testCode) || !strings.Contains(gotBody, `"webhook_secret":"`+testSecret+`"`) {
		t.Fatalf("code must travel only in the header; body=%s", gotBody)
	}
}

func TestSubmitErrorMapping(t *testing.T) {
	cases := []struct {
		status int
		body   string
		kind   Kind
		def    bool
	}{
		{401, `{"message":"Unauthenticated."}`, KindUnauthorized, true},
		{409, `{"message":"A pending registration request already uses this slug."}`, KindConflict, true},
		{422, `{"message":"x","errors":{"webhook_secret":["` + testSecret + `"],"slug":["bad"]}}`, KindValidation, true},
		{429, ``, KindRateLimited, true},
		{503, `{"message":"Application registration is unavailable."}`, KindUnavailable, true},
		{404, ``, KindRejected, true},
		{500, ``, KindUnknown, false},
		{302, ``, KindUnknown, false},
		{202, `{"data":{}}`, KindUnknown, false},
	}
	for _, c := range cases {
		var hits atomic.Int32
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/elsewhere" {
				t.Error("redirect followed")
				return
			}
			hits.Add(1)
			if c.status == 302 {
				w.Header().Set("Location", "/elsewhere")
			}
			w.WriteHeader(c.status)
			_, _ = io.WriteString(w, c.body)
		}))
		_, err := New().Submit(context.Background(), srv.URL, secretbox.NewSecret([]byte(testCode)), req())
		srv.Close()
		var re *Error
		if !errors.As(err, &re) || re.Kind != c.kind || re.Definitive() != c.def {
			t.Fatalf("%d: got %v", c.status, err)
		}
		if hits.Load() != 1 {
			t.Fatalf("%d: %d requests (want exactly 1, no retry)", c.status, hits.Load())
		}
		if msg := err.Error(); strings.Contains(msg, testCode) || strings.Contains(msg, testSecret) {
			t.Fatalf("%d: message leaks a secret: %s", c.status, msg)
		}
		if c.status == 422 && strings.Join(re.Fields, ",") != "slug,webhook_secret" {
			t.Fatalf("fields %v", re.Fields)
		}
	}
}

func TestSubmitTimeoutSendsExactlyOnce(t *testing.T) {
	var hits atomic.Int32
	release := make(chan struct{})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		<-release
	}))
	defer srv.Close()
	defer close(release)
	c := &Client{HTTP: NewHTTPClient(200 * time.Millisecond)}
	_, err := c.Submit(context.Background(), srv.URL, secretbox.NewSecret([]byte(testCode)), req())
	var re *Error
	if !errors.As(err, &re) || re.Kind != KindUnknown || re.Definitive() {
		t.Fatalf("got %v", err)
	}
	time.Sleep(100 * time.Millisecond)
	if hits.Load() != 1 {
		t.Fatalf("%d requests, want 1", hits.Load())
	}
	if strings.Contains(err.Error(), testCode) {
		t.Fatal("message leaks the code")
	}
}

func TestSubmitWithoutConnectionIsDefinitive(t *testing.T) {
	untrusted := httptest.NewTLSServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { t.Error("request sent over an untrusted connection") }))
	defer untrusted.Close()
	untrusted.Config.ErrorLog = log.New(io.Discard, "", 0)
	for _, target := range []string{"http://127.0.0.1:1", untrusted.URL} {
		_, err := New().Submit(context.Background(), target, secretbox.NewSecret([]byte(testCode)), req())
		var re *Error
		if !errors.As(err, &re) || re.Kind != KindUnreachable || !re.Definitive() {
			t.Fatalf("%s: got %v", target, err)
		}
	}
}

func TestValidation(t *testing.T) {
	r := req()
	r.Slug = "Bad--slug"
	if ValidateRequest(r) == nil {
		t.Fatal("bad slug accepted")
	}
	if _, err := New().Submit(context.Background(), "https://ecopa.invalid", secretbox.NewSecret([]byte("short")), req()); err == nil {
		t.Fatal("short code accepted")
	}
}
