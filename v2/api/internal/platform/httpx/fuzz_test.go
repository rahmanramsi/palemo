package httpx_test

import (
	"bytes"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

const fuzzLimit = 256

type fuzzReq struct {
	Name  string   `json:"name"`
	Count int      `json:"count"`
	Tags  []string `json:"tags"`
	Inner *struct {
		Note string `json:"note"`
	} `json:"inner"`
}

// FuzzDecodeJSON: DecodeJSON never panics; every error maps to a client
// problem (4xx, never 500); an oversized body with a declared length is
// always 413 and one of unknown length (chunked) is never accepted; a body
// with an unknown member is never accepted. Seeds run as a normal test; fuzz with
// `go test -run '^$' -fuzz FuzzDecodeJSON -fuzztime 20s ./internal/platform/httpx`.
func FuzzDecodeJSON(f *testing.F) {
	for _, s := range []string{
		`{"name":"a","count":1,"tags":["x"],"inner":{"note":"n"}}`,
		`{"name":"a","role":"admin"}`,
		`{"inner":{"note":"n","tenant_id":"x"}}`,
		`{"name":"a","name":"b"}`,
		`{"name":"a"} {}`,
		`{"count":"1"}`,
		`[]`,
		``,
		`{"name":"` + strings.Repeat("a", fuzzLimit) + `"}`,
	} {
		f.Add([]byte(s))
	}
	f.Fuzz(func(t *testing.T, body []byte) {
		decode := func(chunked bool) error {
			r := httptest.NewRequest(http.MethodPost, "/", bytes.NewReader(body))
			r.Header.Set("Content-Type", "application/json")
			if chunked {
				r.ContentLength = -1
			}
			var dst fuzzReq
			return httpx.DecodeJSON(httptest.NewRecorder(), r, &dst, fuzzLimit)
		}
		err, chunkedErr := decode(false), decode(true)

		if len(body) > fuzzLimit {
			if p := httpx.ProblemFor(err); p.Status != http.StatusRequestEntityTooLarge {
				t.Fatalf("oversized body (%d bytes): status %d, err %v", len(body), p.Status, err)
			}
			// Unknown length: the decoder may stop early on a type/syntax
			// error, but must never accept more than the limit.
			if p := httpx.ProblemFor(chunkedErr); chunkedErr == nil || p.Status < 400 || p.Status >= 500 {
				t.Fatalf("oversized chunked body (%d bytes): status %d, err %v", len(body), p.Status, chunkedErr)
			}
			return
		}
		if (err == nil) != (chunkedErr == nil) {
			t.Fatalf("declared vs chunked length disagree: %v / %v", err, chunkedErr)
		}
		if err == nil {
			// Accepted bodies must contain only declared members: re-decoding
			// into an empty struct with unknown-member rejection must fail
			// unless the body is an empty object.
			if hasUnknownMember(body) {
				t.Fatalf("accepted body with an unknown member: %q", body)
			}
			return
		}
		p := httpx.ProblemFor(err)
		if p.Status < 400 || p.Status >= 500 {
			t.Fatalf("status %d for client input %q (err %v)", p.Status, body, err)
		}
		if strings.Contains(p.Detail, "fuzzReq") || strings.Contains(p.Detail, "httpx") {
			t.Fatalf("problem detail leaks Go type names: %q", p.Detail)
		}
		var ve *apperr.ValidationError
		if errors.As(err, &ve) {
			for _, fe := range ve.Fields {
				if fe.Code != "unknown_field" && fe.Code != "invalid_type" {
					t.Fatalf("unexpected field code %q", fe.Code)
				}
			}
		}
	})
}

// hasUnknownMember reports whether body (valid JSON object) has a member not
// declared by fuzzReq, at top level or inside "inner". Implemented with the
// lenient v1-style decode into maps so it is independent of DecodeJSON.
func hasUnknownMember(body []byte) bool {
	top, ok := decodeObject(body)
	if !ok {
		return false
	}
	for k, v := range top {
		switch k {
		case "name", "count", "tags":
		case "inner":
			if inner, ok := decodeObject(v); ok {
				for k2 := range inner {
					if k2 != "note" {
						return true
					}
				}
			}
		default:
			return true
		}
	}
	return false
}
