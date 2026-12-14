package pagination

import (
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
)

// Sort is a parsed list ?sort= value: a key plus direction ("-key" = descending).
type Sort struct {
	Key  string
	Desc bool
}

// ParseSort parses raw ("" → def). The caller validates raw against the
// contract enum first; Tag is what FilterHash binds the cursor to.
func ParseSort(raw, def string) Sort {
	if raw == "" {
		raw = def
	}
	if k, ok := strings.CutPrefix(raw, "-"); ok {
		return Sort{Key: k, Desc: true}
	}
	return Sort{Key: raw}
}

// Tag is the canonical sort name bound into the cursor hash, e.g.
// "name_asc" / "created_at_desc" (the pre-W3 hashes used "<key>_asc", so
// cursors of the default order stay valid).
func (s Sort) Tag() string {
	if s.Desc {
		return s.Key + "_desc"
	}
	return s.Key + "_asc"
}

// Shape is the SQL query shape for one keyset fetch.
type Shape int

const (
	// After: ascending, strictly after the boundary (first page: low sentinel).
	After Shape = iota
	// Before: descending, strictly before the boundary.
	Before
	// Last: descending from the end, no boundary (first page of a
	// descending text sort, where no high sentinel exists).
	Last
)

// ShapeOf maps a Keyset fetch (first page = after == nil; backward = toward
// the list start) to the query shape for this sort. Ascending lists read
// After forward and Before backward; descending lists are the mirror, and
// their first page is Last. Keyset reverses backward pages, so Before rows
// (descending) and After rows (ascending) both come back in list order.
func (s Sort) ShapeOf(first, backward bool) Shape {
	switch {
	case !s.Desc && !backward:
		return After
	case !s.Desc:
		return Before
	case backward:
		return After
	case first:
		return Last
	default:
		return Before
	}
}

// TimeValue is the canonical cursor value of a timestamp sort key.
func TimeValue(t pgtype.Timestamptz) string {
	return t.Time.UTC().Format(time.RFC3339Nano)
}

// TimeBound parses the boundary of a timestamp sort key. On the first page
// (after == nil) it returns -infinity, or +infinity for Last (descending),
// so the After/Before query serves the first page too.
func TimeBound(after []string, shape Shape) (pgtype.Timestamptz, error) {
	if after == nil {
		if shape == Last {
			return pgtype.Timestamptz{InfinityModifier: pgtype.Infinity, Valid: true}, nil
		}
		return pgtype.Timestamptz{InfinityModifier: pgtype.NegativeInfinity, Valid: true}, nil
	}
	if len(after) != 1 {
		return pgtype.Timestamptz{}, ErrInvalidCursor
	}
	t, err := time.Parse(time.RFC3339Nano, after[0])
	if err != nil {
		return pgtype.Timestamptz{}, ErrInvalidCursor
	}
	return pgtype.Timestamptz{Time: t, Valid: true}, nil
}

// DateBound is TimeBound for a date sort key ("2006-01-02").
func DateBound(after []string, shape Shape) (pgtype.Date, error) {
	if after == nil {
		if shape == Last {
			return pgtype.Date{InfinityModifier: pgtype.Infinity, Valid: true}, nil
		}
		return pgtype.Date{InfinityModifier: pgtype.NegativeInfinity, Valid: true}, nil
	}
	if len(after) != 1 {
		return pgtype.Date{}, ErrInvalidCursor
	}
	d, err := time.Parse(time.DateOnly, after[0])
	if err != nil {
		return pgtype.Date{}, ErrInvalidCursor
	}
	return pgtype.Date{Time: d, Valid: true}, nil
}

// NameBound is the boundary of a text sort key ("" on the first page; names
// are never empty, so every row sorts after it).
func NameBound(after []string) (string, error) {
	if after == nil {
		return "", nil
	}
	if len(after) != 1 {
		return "", ErrInvalidCursor
	}
	return after[0], nil
}
