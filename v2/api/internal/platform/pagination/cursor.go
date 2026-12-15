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

const Version = 1

const (
	MaxEncodedLen = 512
	MaxSortValues = 4
	MaxValueLen   = 128
)

const (
	DefaultLimit = 50
	MaxLimit     = 100
)

type Direction string

const (
	Next Direction = "next"
	Prev Direction = "prev"
)

type Cursor struct {
	Dir    Direction
	Values []string
	ID     uuid.UUID
}

func (c Cursor) IsZero() bool { return c.Dir == "" }

type wire struct {
	V int       `json:"v"`
	D Direction `json:"d"`
	S []string  `json:"s"`
	I string    `json:"i"`
	F string    `json:"f"`
}

type Filters map[string]string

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

var ErrInvalidCursor = apperr.New(apperr.ErrBadRequest, httpx.CodeInvalidCursor,
	"The cursor is invalid for this request. Restart from the first page.")

var errTooLong = errors.New("pagination: cursor too long")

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

func Decode[S ~string](s *S, filterHash string) (Cursor, error) {
	if s == nil || *s == "" {
		return Cursor{}, nil
	}
	return DecodeString(string(*s), filterHash)
}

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

func PageSize[T ~int32 | ~int | ~int64](limit *T) int {
	if limit == nil {
		return DefaultLimit
	}
	return int(min(max(int64(*limit), 1), MaxLimit))
}
