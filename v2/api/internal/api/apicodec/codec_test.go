package apicodec_test

import (
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/api/apicodec"
	"github.com/palemo/palemo/v2/api/internal/api/gen"
)

// TestNullableEncoding guards the json/v2 + nullable.Nullable trap: an
// unspecified Nullable must never encode as the zero value of T.
func TestNullableEncoding(t *testing.T) {
	t.Parallel()
	type optional struct {
		S nullable.Nullable[string] `json:"s,omitempty"`
	}
	at := time.Date(2026, 12, 11, 9, 0, 0, 0, time.UTC)
	id := uuid.MustParse("0193f0d2-7a3c-7000-8000-000000000001")
	cases := []struct {
		name string
		v    any
		want []string // substrings that must appear
		not  []string // substrings that must not appear
	}{
		{"required unset → null", gen.ChecklistItem{}, []string{`"done_at":null`, `"done_by":null`}, []string{`"done_at":"0001-01-01`, `"done_by":"00000000`}},
		{"required null → null", gen.ChecklistItem{DoneAt: nullable.NewNullNullable[time.Time]()}, []string{`"done_at":null`}, nil},
		{"required set → value", gen.ChecklistItem{DoneAt: nullable.NewNullableWithValue(at), DoneBy: nullable.NewNullableWithValue(id)},
			[]string{`"done_at":"2026-12-11T09:00:00Z"`, `"done_by":"0193f0d2-7a3c-7000-8000-000000000001"`}, nil},
		{"omitempty unset → omitted", optional{}, []string{`{}`}, []string{`"s"`}},
		{"omitempty null → omitted", optional{S: nullable.NewNullNullable[string]()}, []string{`{}`}, nil},
		{"omitempty set → value", optional{S: nullable.NewNullableWithValue("x")}, []string{`"s":"x"`}, nil},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			var sb strings.Builder
			if err := (apicodec.Codec{}).MarshalWrite(&sb, tc.v); err != nil {
				t.Fatal(err)
			}
			b, err := apicodec.Codec{}.Marshal(tc.v)
			if err != nil {
				t.Fatal(err)
			}
			for _, out := range []string{sb.String(), string(b)} {
				for _, w := range tc.want {
					if !strings.Contains(out, w) {
						t.Errorf("%s: missing %s", out, w)
					}
				}
				for _, n := range tc.not {
					if strings.Contains(out, n) {
						t.Errorf("%s: unexpected %s", out, n)
					}
				}
			}
		})
	}
}
