package idempotency

import (
	"bytes"
	"io"
	"net/http/httptest"
	"strings"
	"testing"
)

type rawReq struct {
	Params struct{ IdempotencyKey string }
	Body   io.Reader
}

type jsonReq struct {
	Params struct{ IdempotencyKey string }
	Body   *struct{ Name string }
}

// TestRawBodyFingerprint: a raw (non-JSON) body is buffered once, replayed to
// the handler, and its bytes are part of the fingerprint (same key with
// another file → different fingerprint); JSON bodies are unaffected.
func TestRawBodyFingerprint(t *testing.T) {
	r := httptest.NewRequest("POST", "/api/v1/divisions/x/imports/objectives", nil)
	fp := func(body string) ([]byte, any) {
		t.Helper()
		req, raw, err := bufferRawBody(rawReq{Body: strings.NewReader(body)})
		if err != nil {
			t.Fatal(err)
		}
		sum, err := fingerprint(r, req, raw)
		if err != nil {
			t.Fatal(err)
		}
		return sum, req
	}
	a, req := fp("file-a")
	b, _ := fp("file-b")
	a2, _ := fp("file-a")
	if bytes.Equal(a, b) || !bytes.Equal(a, a2) {
		t.Fatalf("fingerprint must depend on the raw body only: a=%x b=%x a2=%x", a, b, a2)
	}
	rr, ok := req.(rawReq)
	if !ok {
		t.Fatalf("request type %T", req)
	}
	got, err := io.ReadAll(rr.Body)
	if err != nil || string(got) != "file-a" {
		t.Fatalf("handler body = %q, %v", got, err)
	}

	j := jsonReq{Body: &struct{ Name string }{"x"}}
	out, raw, err := bufferRawBody(j)
	jr, ok := out.(jsonReq)
	if err != nil || raw != nil || !ok || jr.Body != j.Body {
		t.Fatalf("JSON request changed: %v %v %v", out, raw, err)
	}
}
