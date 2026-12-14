// Package pagination implements the opaque two-way list cursor of PLAN §2a/§2c.
//
// A cursor is base64url (no padding) of a small JSON object carrying a format
// version, the direction (next/prev), the sort-key values of the boundary row
// plus its id as tie-breaker, and a hash of the normalized filter set and
// sort of the request that issued it. Decode rejects anything malformed,
// from another version, oversized, or issued for different filters/sort with
// a 400 problem `invalid_cursor` (pass the error to httpx.WriteError).
//
// Cursors are not signed: a client that edits one can only move to another
// position of the same tenant-scoped, filtered query, which it could reach by
// paging anyway. Authorization and tenant filters never come from the cursor.
//
// Usage in a list handler:
//
//	fh := pagination.FilterHash("created_at_desc", pagination.Filters{"division_id": div, "year": "2026"})
//	cur, err := pagination.Decode(params.Cursor, fh) // zero Cursor when nil/empty
//	if err != nil { return err }
//	... query with cur.Dir / cur.Values / cur.ID, limit+1 rows ...
//	next, _ := pagination.Encode(pagination.Cursor{Dir: pagination.Next, Values: []string{last.CreatedAt.Format(time.RFC3339Nano)}, ID: last.ID}, fh)
package pagination

import (
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"net/url"
	"slices"
	"strings"
	"uuid"

	"encoding/json/v2"

	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

// Version is the current cursor format version.
const Version = 1

// Limits (the contract caps the cursor parameter at 512 characters).
const (
	MaxEncodedLen = 512
	MaxSortValues = 4
	MaxValueLen   = 128
)

// Page size (openapi.yaml Limit: default 50, max 100).
const (
	DefaultLimit = 50
	MaxLimit     = 100
)

// Direction of travel from the boundary row.
type Direction string

const (
	Next Direction = "next" // rows after the boundary in sort order
	Prev Direction = "prev" // rows before the boundary in sort order
)

// Cursor is the decoded position. The zero value (Dir == "") means "first page".
type Cursor struct {
	Dir    Direction
	Values []string // sort-key values of the boundary row, in sort order (format them canonically, e.g. RFC 3339 nano)
	ID     uuid.UUID
}

// IsZero reports whether c is the first-page cursor.
func (c Cursor) IsZero() bool { return c.Dir == "" }

type wire struct {
	V int       `json:"v"`
	D Direction `json:"d"`
	S []string  `json:"s"`
	I string    `json:"i"`
	F string    `json:"f"`
}

// Filters is the set of request filters a cursor is bound to. Include every
// parameter that changes the result set or order (not cursor/limit).
type Filters map[string]string

// FilterHash returns a short hash of sort plus filters, independent of map
// order. Empty filter values are ignored (absent and empty are equivalent).
func FilterHash(sort string, f Filters) string {
	keys := make([]string, 0, len(f))
	for k, v := range f {
		if v != "" {
			keys = append(keys, k)
		}
	}
	slices.Sort(keys)
	var b strings.Builder
	b.WriteString("sort=" + url.QueryEscape(sort))
	for _, k := range keys {
		b.WriteString("&" + url.QueryEscape(k) + "=" + url.QueryEscape(f[k]))
	}
	sum := sha256.Sum256([]byte(b.String()))
	return base64.RawURLEncoding.EncodeToString(sum[:12])
}

// ErrInvalidCursor is the 400 invalid_cursor error returned by Decode.
var ErrInvalidCursor = apperr.New(apperr.ErrBadRequest, httpx.CodeInvalidCursor,
	"The cursor is invalid for this request. Restart from the first page.")

// errTooLong is returned by Encode when the cursor would exceed MaxEncodedLen.
var errTooLong = errors.New("pagination: cursor too long")

// Encode returns the opaque cursor string for c bound to filterHash.
func Encode(c Cursor, filterHash string) (string, error) {
	if err := validate(c); err != nil {
		return "", err
	}
	b, err := json.Marshal(wire{V: Version, D: c.Dir, S: c.Values, I: c.ID.String(), F: filterHash})
	if err != nil {
		return "", err
	}
	s := base64.RawURLEncoding.EncodeToString(b)
	if len(s) > MaxEncodedLen {
		return "", errTooLong
	}
	return s, nil
}

// Decode parses s (nil or "" → zero Cursor, first page) and checks it was
// issued for filterHash. Every failure is ErrInvalidCursor.
func Decode[S ~string](s *S, filterHash string) (Cursor, error) {
	if s == nil || *s == "" {
		return Cursor{}, nil
	}
	return DecodeString(string(*s), filterHash)
}

// DecodeString is Decode for a plain string ("" → zero Cursor).
func DecodeString(s, filterHash string) (Cursor, error) {
	if s == "" {
		return Cursor{}, nil
	}
	if len(s) > MaxEncodedLen {
		return Cursor{}, ErrInvalidCursor
	}
	raw, err := base64.RawURLEncoding.Strict().DecodeString(s)
	if err != nil {
		return Cursor{}, ErrInvalidCursor
	}
	var w wire
	if err := json.Unmarshal(raw, &w, json.RejectUnknownMembers(true)); err != nil {
		return Cursor{}, ErrInvalidCursor
	}
	if w.V != Version || w.F == "" || w.F != filterHash {
		return Cursor{}, ErrInvalidCursor
	}
	id, err := uuid.Parse(w.I)
	if err != nil || id == uuid.Nil() || id.String() != w.I {
		return Cursor{}, ErrInvalidCursor
	}
	c := Cursor{Dir: w.D, Values: w.S, ID: id}
	if validate(c) != nil {
		return Cursor{}, ErrInvalidCursor
	}
	return c, nil
}

func validate(c Cursor) error {
	if c.Dir != Next && c.Dir != Prev {
		return errors.New("pagination: direction must be next or prev")
	}
	if c.ID == uuid.Nil() {
		return errors.New("pagination: id is required")
	}
	if len(c.Values) > MaxSortValues {
		return errors.New("pagination: too many sort values")
	}
	for _, v := range c.Values {
		if len(v) > MaxValueLen {
			return errors.New("pagination: sort value too long")
		}
	}
	return nil
}

// PageSize returns the effective page size for the generated limit
// parameter: DefaultLimit when nil, clamped to [1, MaxLimit].
func PageSize[T ~int32 | ~int | ~int64](limit *T) int {
	if limit == nil {
		return DefaultLimit
	}
	return int(min(max(int64(*limit), 1), MaxLimit))
}
