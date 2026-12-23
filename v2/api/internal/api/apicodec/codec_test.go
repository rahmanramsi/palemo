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

func TestUnspecifiedNullableNeverEncodesAsZeroValue(t *testing.T) {
	t.Parallel()
	type optional struct {
		S nullable.Nullable[string] `json:"s,omitempty"`
	}
	at := time.Date(2026, 12, 11, 9, 0, 0, 0, time.UTC)
	id := uuid.MustParse("0193f0d2-7a3c-7000-8000-000000000001")
	cases := []struct {
		name           string
		v              any
		mustContain    []string
		mustNotContain []string
	}{
		{"required unset → null", gen.TaskFollower{}, []string{`"added_by":null`}, []string{`"added_by":"00000000`}},
		{"required unset time → null", gen.NotificationGroup{}, []string{`"returned_from_snooze_at":null`}, []string{`"returned_from_snooze_at":"0001-01-01`}},
		{"required null → null", gen.NotificationGroup{ReturnedFromSnoozeAt: nullable.NewNullNullable[time.Time]()}, []string{`"returned_from_snooze_at":null`}, nil},
		{"required set → value", gen.NotificationGroup{ReturnedFromSnoozeAt: nullable.NewNullableWithValue(at)}, []string{`"returned_from_snooze_at":"2026-12-11T09:00:00Z"`}, nil},
		{"required set uuid → value", gen.TaskFollower{AddedBy: nullable.NewNullableWithValue(id)}, []string{`"added_by":"0193f0d2-7a3c-7000-8000-000000000001"`}, nil},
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
				for _, w := range tc.mustContain {
					if !strings.Contains(out, w) {
						t.Errorf("%s: missing %s", out, w)
					}
				}
				for _, n := range tc.mustNotContain {
					if strings.Contains(out, n) {
						t.Errorf("%s: unexpected %s", out, n)
					}
				}
			}
		})
	}
}
