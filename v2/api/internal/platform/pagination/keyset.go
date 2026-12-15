package pagination

import (
	"slices"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
)

type Page[T any] struct {
	Items      []T
	NextCursor *string
	PrevCursor *string
}

type KeysetFetch[R any] func(after []string, id uuid.UUID, limit int32, backward bool) ([]R, error)

type KeysetResolve func(id uuid.UUID) ([]string, error)

func Keyset[R any](cursor *string, limit int, filterHash string, key func(R) ([]string, uuid.UUID), resolve KeysetResolve, fetch KeysetFetch[R]) (Page[R], error) {
	cur, err := Decode(cursor, filterHash)
	if err != nil {
		return Page[R]{}, err
	}
	if !cur.IsZero() && len(cur.Values) == 0 {
		if resolve == nil {
			return Page[R]{}, ErrInvalidCursor
		}
		vals, err := resolve(cur.ID)
		if err != nil {
			return Page[R]{}, err
		}
		cur.Values = vals
	}
	size := limit
	if size < 1 || size > MaxLimit {
		size = DefaultLimit
	}
	var after []string
	id := uuid.Nil()
	if !cur.IsZero() {
		after, id = cur.Values, cur.ID
	}
	backward := cur.Dir == Prev
	rows, err := fetch(after, id, intconv.SaturateInt32(size+1), backward)
	if err != nil {
		return Page[R]{}, err
	}
	more := len(rows) > size
	if more {
		rows = rows[:size]
	}
	if backward {
		slices.Reverse(rows)
	}
	encodeAt := func(dir Direction, vals []string, i uuid.UUID) (*string, error) {
		if !valuesFitInCursor(vals) {
			vals = nil
		}
		s, err := Encode(Cursor{Dir: dir, Values: vals, ID: i}, filterHash)
		if err != nil {
			return nil, err
		}
		return &s, nil
	}
	p := Page[R]{Items: rows}
	if len(rows) == 0 {
		if cur.IsZero() {
			return p, nil
		}
		dir := Prev
		if backward {
			dir = Next
		}
		c, err := encodeAt(dir, after, id)
		if err != nil {
			return Page[R]{}, err
		}
		if backward {
			p.NextCursor = c
		} else {
			p.PrevCursor = c
		}
		return p, nil
	}
	hasNext, hasPrev := more, !cur.IsZero()
	if backward {
		hasNext, hasPrev = true, more
	}
	if hasNext {
		v, i := key(rows[len(rows)-1])
		if p.NextCursor, err = encodeAt(Next, v, i); err != nil {
			return Page[R]{}, err
		}
	}
	if hasPrev {
		v, i := key(rows[0])
		if p.PrevCursor, err = encodeAt(Prev, v, i); err != nil {
			return Page[R]{}, err
		}
	}
	return p, nil
}

func valuesFitInCursor(vals []string) bool {
	for _, v := range vals {
		if len(v) > MaxValueLen {
			return false
		}
	}
	return true
}

func MapPage[R, T any](p Page[R], f func(R) T) Page[T] {
	out := Page[T]{Items: make([]T, 0, len(p.Items)), NextCursor: p.NextCursor, PrevCursor: p.PrevCursor}
	for _, r := range p.Items {
		out.Items = append(out.Items, f(r))
	}
	return out
}
