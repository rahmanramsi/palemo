package pagination

import (
	"slices"
	"uuid"
)

// Page is one page of a keyset-paginated list ({items, next_cursor, prev_cursor}).
type Page[T any] struct {
	Items      []T
	NextCursor *string
	PrevCursor *string
}

// KeysetFetch loads up to limit rows strictly after (forward, in list order)
// or strictly before (backward, in REVERSED list order) the boundary. On the
// first page after is nil (no boundary); otherwise after holds the boundary
// row's sort values (as produced by the key function) and id its id.
type KeysetFetch[R any] func(after []string, id uuid.UUID, limit int32, backward bool) ([]R, error)

// KeysetResolve re-reads the sort values of boundary row id when they did
// not fit in the cursor (any value > MaxValueLen bytes). It must apply the
// same tenant + visibility predicate as the list and return
// ErrInvalidCursor when the row is missing or not visible. May be nil when
// every sort value is short (dates, numbers, ids, enums).
type KeysetResolve func(id uuid.UUID) ([]string, error)

// Keyset paginates rows ordered by a multi-column key plus id (the generic
// form of org.PageByName, for orders such as `year DESC, name, id`,
// `finish_date, id` or `due_date NULLS LAST, priority_rank, id`).
//
//   - cursor/limit: raw request values (limit already validated 1..MaxLimit
//     by the handler; 0 → DefaultLimit).
//   - filterHash: FilterHash(sort, filters) binding the cursor to the
//     request (400 invalid_cursor on mismatch).
//   - key: the boundary values of a row in sort order (canonical strings:
//     dates "2006-01-02", ints strconv, NULL as "" with a separate flag
//     value when the column is nullable) and its id. At most MaxSortValues.
//
// The fetch function translates (after, id, backward) into the SQL row
// comparison; Keyset only handles limit+1 probing, reversing backward pages
// and encoding next/prev cursors (same semantics as org.PageByName,
// including the "rows vanished" back-link on an empty page).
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
	rows, err := fetch(after, id, int32(size+1), backward) //nolint:gosec // size <= MaxLimit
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
		for _, v := range vals {
			if len(v) > MaxValueLen {
				vals = nil // re-read by id (resolve)
				break
			}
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

// MapPage converts the items of a page.
func MapPage[R, T any](p Page[R], f func(R) T) Page[T] {
	out := Page[T]{Items: make([]T, 0, len(p.Items)), NextCursor: p.NextCursor, PrevCursor: p.PrevCursor}
	for _, r := range p.Items {
		out.Items = append(out.Items, f(r))
	}
	return out
}
