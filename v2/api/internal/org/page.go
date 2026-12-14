package org

import (
	"slices"
	"uuid"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

// Page is one page of a keyset-paginated list.
type Page[T any] struct {
	Items      []T
	NextCursor *string
	PrevCursor *string
}

// ListQuery is the raw list input shared by every list endpoint.
type ListQuery struct {
	Cursor *string // opaque cursor from a previous page
	Limit  int     // effective page size (pagination.PageSize)
}

// FetchFunc loads up to limit rows strictly after (forward, ascending) or
// strictly before (backward, descending) the boundary (name, id). The
// first page passes ("", uuid.Nil()); names are never empty.
type FetchFunc[R any] func(name string, id uuid.UUID, limit int32, backward bool) ([]R, error)

// ResolveFunc returns the current sort name of the boundary row id (used
// when the name did not fit in the cursor). A missing row is
// pagination.ErrInvalidCursor (the client restarts from the first page).
type ResolveFunc func(id uuid.UUID) (string, error)

// PageByName paginates rows ordered by (name, id) — the order the contract
// documents for divisions, teams, users and people. filterHash binds the
// cursor to the request filters (400 invalid_cursor on mismatch).
//
// The cursor carries the boundary name when it fits pagination.MaxValueLen
// bytes; longer names (up to 200 characters, i.e. up to 800 bytes) are left
// out to respect the 512-character cursor limit and are re-read by id with
// resolve (one indexed, tenant-scoped lookup).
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
		// Rows around the boundary vanished (deleted, renamed, hidden):
		// keep a way back to the other side of the boundary so the client
		// is not stranded on an empty page.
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
	// Forward: a next page exists when more rows were found; a previous page
	// exists when we started from a cursor. Backward: mirrored.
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

// MapPage converts the items of a page.
func MapPage[R, T any](p Page[R], f func(R) T) Page[T] {
	out := Page[T]{Items: make([]T, 0, len(p.Items)), NextCursor: p.NextCursor, PrevCursor: p.PrevCursor}
	for _, r := range p.Items {
		out.Items = append(out.Items, f(r))
	}
	return out
}

// Sort keys of the name-sorted lists (contract NameSort).
const (
	SortName      = "name"
	SortCreatedAt = "created_at"
)

// NameList is the search/sort input of GET /divisions, /teams and
// /project-templates: Q is the lower-cased trimmed substring ("" = none),
// Sort the parsed NameSort (default name).
type NameList struct {
	Q    string
	Sort pagination.Sort
}

// nameOrCreatedKey returns the keyset key of a row for the sort: the name,
// or created_at as RFC 3339 nano (UTC), then id.
func nameOrCreatedKey[R any](s pagination.Sort, f func(R) (string, pgtype.Timestamptz, uuid.UUID)) func(R) ([]string, uuid.UUID) {
	return func(r R) ([]string, uuid.UUID) {
		name, at, id := f(r)
		if s.Key == SortCreatedAt {
			return []string{pagination.TimeValue(at)}, id
		}
		return []string{name}, id
	}
}

// fromKeyset converts a pagination page to an org page.
func fromKeyset[R, T any](p pagination.Page[R], f func(R) T) Page[T] {
	m := pagination.MapPage(p, f)
	return Page[T](m)
}
