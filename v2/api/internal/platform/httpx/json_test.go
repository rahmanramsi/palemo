package httpx_test

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

// Mass-assignment guard: DecodeJSON rejects members the request type does not declare.
func TestDecodeJSONRejectsUnknownFields(t *testing.T) {
	type req struct {
		Name string `json:"name"`
	}
	r := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"name":"a","role":"admin"}`))
	r.Header.Set("Content-Type", "application/json")
	var dst req
	err := httpx.DecodeJSON(httptest.NewRecorder(), r, &dst, 0)

	ve, ok := errors.AsType[*apperr.ValidationError](err)
	if !ok || len(ve.Fields) != 1 || ve.Fields[0].Field != "role" || ve.Fields[0].Code != "unknown_field" {
		t.Fatalf("err = %v, want ValidationError{role: unknown_field}", err)
	}
	if p := httpx.ProblemFor(err); p.Status != http.StatusUnprocessableEntity {
		t.Fatalf("status = %d, want 422", p.Status)
	}
}
