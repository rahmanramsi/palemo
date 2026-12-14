package pagination_test

import (
	"encoding/base64"
	"errors"
	"net/http"
	"strings"
	"testing"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

var (
	testID = uuid.MustParse("0193f0d2-7a3c-7000-8000-000000000001")
	fh     = pagination.FilterHash("created_at_desc", pagination.Filters{"division_id": "d1", "year": "2026"})
)

func mustEncode(t testing.TB, c pagination.Cursor, hash string) string {
	t.Helper()
	s, err := pagination.Encode(c, hash)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func b64(s string) string { return base64.RawURLEncoding.EncodeToString([]byte(s)) }

// TestCursorBinding: a cursor only works for the filters/sort that issued
// it; tampered or foreign cursors are 400 invalid_cursor.
func TestCursorBinding(t *testing.T) {
	t.Parallel()
	c := pagination.Cursor{Dir: pagination.Prev, Values: []string{"2026-12-11T09:00:00Z"}, ID: testID}
	s := mustEncode(t, c, fh)
	got, err := pagination.DecodeString(s, fh)
	if err != nil || got.Dir != c.Dir || got.ID != c.ID || len(got.Values) != 1 || got.Values[0] != c.Values[0] {
		t.Fatalf("round trip: %+v, %v", got, err)
	}
	if fh != pagination.FilterHash("created_at_desc", pagination.Filters{"year": "2026", "division_id": "d1", "q": ""}) {
		t.Fatal("filter hash depends on map order or empty values")
	}

	bad := map[string]string{
		"other filters": s, // decoded against a different hash below
		"not base64":    "%%%",
		"padded":        s + "=",
		"not json":      b64("nope"),
		"old version":   b64(`{"v":0,"d":"next","s":[],"i":"` + testID.String() + `","f":"` + fh + `"}`),
		"bad direction": b64(`{"v":1,"d":"up","s":[],"i":"` + testID.String() + `","f":"` + fh + `"}`),
		"nil id":        b64(`{"v":1,"d":"next","s":[],"i":"00000000-0000-0000-0000-000000000000","f":"` + fh + `"}`),
		"unknown field": b64(`{"v":1,"d":"next","s":[],"i":"` + testID.String() + `","f":"` + fh + `","x":1}`),
		"too long":      strings.Repeat("A", pagination.MaxEncodedLen+1),
	}
	for name, in := range bad {
		hash := fh
		if name == "other filters" {
			hash = pagination.FilterHash("created_at_desc", pagination.Filters{"division_id": "d2", "year": "2026"})
		}
		_, err := pagination.DecodeString(in, hash)
		if !errors.Is(err, pagination.ErrInvalidCursor) {
			t.Errorf("%s: err = %v, want ErrInvalidCursor", name, err)
			continue
		}
		if p := httpx.ProblemFor(err); p.Status != http.StatusBadRequest || p.Code != httpx.CodeInvalidCursor {
			t.Errorf("%s: problem %d %s", name, p.Status, p.Code)
		}
	}
}

// FuzzDecodeCursor: Decode never panics, and anything it accepts re-encodes
// to a cursor that decodes to the same value.
func FuzzDecodeCursor(f *testing.F) {
	f.Add(mustEncode(f, pagination.Cursor{Dir: pagination.Next, Values: []string{"a", "2026-12-11"}, ID: testID}, fh))
	f.Add(mustEncode(f, pagination.Cursor{Dir: pagination.Prev, ID: testID}, fh))
	f.Add(b64(`{"v":1,"d":"next","s":null,"i":"` + testID.String() + `","f":"` + fh + `"}`))
	f.Add(b64(`{"v":1,"d":"next","s":["` + strings.Repeat("x", 200) + `"],"i":"` + testID.String() + `","f":"` + fh + `"}`))
	f.Add(b64(`{"v":1,"v":1}`))
	f.Add("")
	f.Add("e30")
	f.Fuzz(func(t *testing.T, s string) {
		c, err := pagination.DecodeString(s, fh)
		if err != nil {
			if !errors.Is(err, pagination.ErrInvalidCursor) {
				t.Fatalf("unexpected error type %T: %v", err, err)
			}
			return
		}
		if s == "" {
			if !c.IsZero() {
				t.Fatal("empty cursor not zero")
			}
			return
		}
		again, err := pagination.DecodeString(mustEncode(t, c, fh), fh)
		if err != nil || again.Dir != c.Dir || again.ID != c.ID || len(again.Values) != len(c.Values) {
			t.Fatalf("re-encode mismatch: %+v vs %+v (%v)", c, again, err)
		}
	})
}
