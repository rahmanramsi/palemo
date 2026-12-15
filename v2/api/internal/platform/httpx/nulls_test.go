package httpx_test

import (
	"errors"
	"testing"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

func TestRejectNullsTheContractDisallowsInsteadOfTreatingThemAsAbsent(t *testing.T) {
	t.Parallel()
	type patch struct {
		Theme  *string                   `json:"theme,omitempty"`
		Vision nullable.Nullable[string] `json:"vision,omitempty"`
		Tags   []string                  `json:"tags,omitempty"`
		Extra  any                       `json:"extra,omitempty"`
	}
	for in, want := range map[string]error{
		`null`:                       apperr.ErrBadRequest,
		`{"theme":null}`:             apperr.ErrValidation,
		`{"tags":["a",null]}`:        apperr.ErrValidation,
		`{"tags":null}`:              apperr.ErrValidation,
		`{"vision":null}`:            nil,
		`{"extra":null}`:             nil,
		`{"theme":"dark"}`:           nil,
		`{"vision":"x","a~/b":null}`: nil,
	} {
		var p patch
		err := httpx.ClassifyJSONDecodeError(httpx.RejectNulls([]byte(in), &p))
		if want == nil && err != nil || want != nil && !errors.Is(err, want) {
			t.Errorf("%s: err = %v, want %v", in, err, want)
		}
	}
}
