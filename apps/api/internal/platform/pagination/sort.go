package pagination

import (
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
)

type Sort struct {
	Key  string
	Desc bool
}

func ParseSort(raw, def string) Sort {
	if raw == "" {
		raw = def
	}
	if k, ok := strings.CutPrefix(raw, "-"); ok {
		return Sort{Key: k, Desc: true}
	}
	return Sort{Key: raw}
}

func (s Sort) Tag() string {
	if s.Desc {
		return s.Key + "_desc"
	}
	return s.Key + "_asc"
}

type Shape int

const (
	After Shape = iota
	Before
	Last
)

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

func TimeValue(t pgtype.Timestamptz) string {
	return t.Time.UTC().Format(time.RFC3339Nano)
}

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

const sortsBeforeEveryName = ""

func NameBound(after []string) (string, error) {
	if after == nil {
		return sortsBeforeEveryName, nil
	}
	if len(after) != 1 {
		return "", ErrInvalidCursor
	}
	return after[0], nil
}
