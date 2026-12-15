package org

import (
	"slices"
	"uuid"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

type Page[T any] struct {
	Items      []T
	NextCursor *string
	PrevCursor *string
}

type ListQuery struct {
	Cursor *string
	Limit  int
}

type FetchFunc[R any] func(name string, id uuid.UUID, limit int32, backward bool) ([]R, error)

type ResolveFunc func(id uuid.UUID) (string, error)

func PageByName[R any](lq ListQuery, filterHash string, key func(R) (string, uuid.UUID), resolve ResolveFunc, fetch FetchFunc[R]) (Page[R], error) {
	cur, err := pagination.Decode(lq.Cursor, filterHash)
	if err != nil {
		return Page[R]{}, err
	}
	if !cur.IsZero() {
		switch len(cur.Values) {
		case 1:
		case 0:
			n, err := resolve(cur.ID)
			if err != nil {
				return Page[R]{}, err
			}
			cur.Values = []string{n}
		default:
			return Page[R]{}, pagination.ErrInvalidCursor
		}
	}
	size := lq.Limit
	if size < 1 || size > pagination.MaxLimit {
		size = pagination.DefaultLimit
	}
	name, id := "", uuid.Nil()
	if !cur.IsZero() {
		name, id = cur.Values[0], cur.ID
	}
	backward := cur.Dir == pagination.Prev
	rows, err := fetch(name, id, int32(size+1), backward)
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
	encodeAt := func(dir pagination.Direction, n string, i uuid.UUID) (*string, error) {
		var vals []string
		if len(n) <= pagination.MaxValueLen {
			vals = []string{n}
		}
		s, err := pagination.Encode(pagination.Cursor{Dir: dir, Values: vals, ID: i}, filterHash)
		if err != nil {
			return nil, err
		}
		return &s, nil
	}
	encode := func(dir pagination.Direction, r R) (*string, error) {
		n, i := key(r)
		return encodeAt(dir, n, i)
	}
	p := Page[R]{Items: rows}
	if len(rows) == 0 {
		if cur.IsZero() {
			return p, nil
		}
		dir := pagination.Prev
		if backward {
			dir = pagination.Next
		}
		c, err := encodeAt(dir, name, id)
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
		if p.NextCursor, err = encode(pagination.Next, rows[len(rows)-1]); err != nil {
			return Page[R]{}, err
		}
	}
	if hasPrev {
		if p.PrevCursor, err = encode(pagination.Prev, rows[0]); err != nil {
			return Page[R]{}, err
		}
	}
	return p, nil
}

func MapPage[R, T any](p Page[R], f func(R) T) Page[T] {
	out := Page[T]{Items: make([]T, 0, len(p.Items)), NextCursor: p.NextCursor, PrevCursor: p.PrevCursor}
	for _, r := range p.Items {
		out.Items = append(out.Items, f(r))
	}
	return out
}

const (
	SortName      = "name"
	SortCreatedAt = "created_at"
)

type NameList struct {
	Q    string
	Sort pagination.Sort
}

func nameOrCreatedKey[R any](s pagination.Sort, f func(R) (string, pgtype.Timestamptz, uuid.UUID)) func(R) ([]string, uuid.UUID) {
	return func(r R) ([]string, uuid.UUID) {
		name, at, id := f(r)
		if s.Key == SortCreatedAt {
			return []string{pagination.TimeValue(at)}, id
		}
		return []string{name}, id
	}
}

func fromKeyset[R, T any](p pagination.Page[R], f func(R) T) Page[T] {
	m := pagination.MapPage(p, f)
	return Page[T](m)
}
