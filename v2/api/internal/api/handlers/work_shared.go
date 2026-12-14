package handlers

import (
	"time"

	"github.com/oapi-codegen/nullable"
	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

// Helpers shared by the wave-3 areas (objectives.go, projects.go, tasks.go).
// Owned by the foundation stage: domain agents call them but do not edit
// this file; put area-specific helpers in the area's own files with an
// area prefix (obj*, proj*, task*) to avoid name clashes in this package.
// Also reusable from org_validate.go / org.go: requiredName, optionalText,
// errEmptyBody, errNoFields, errParam, listQuery, nullableStr, uniqueIDs,
// mapItems, personOut, apiBase.

// nullableOf maps a pointer to a JSON nullable (nil → null).
func nullableOf[T any](p *T) nullable.Nullable[T] {
	if p == nil {
		return nullable.NewNullNullable[T]()
	}
	return nullable.NewNullableWithValue(*p)
}

// nullableIn reads an optional nullable request member: set reports whether
// it was present, val is nil for an explicit null.
func nullableIn[T any](n nullable.Nullable[T]) (val *T, set bool) {
	if !n.IsSpecified() {
		return nil, false
	}
	if n.IsNull() {
		return nil, true
	}
	v := n.MustGet()
	return &v, true
}

// dateOut converts a calendar date (00:00 UTC, see progress.DateOf) to the
// contract `format: date`.
func dateOut(t time.Time) openapi_types.Date {
	return openapi_types.Date{Time: t.UTC()}
}

// nullableDateOut is dateOut for nullable dates.
func nullableDateOut(t *time.Time) nullable.Nullable[openapi_types.Date] {
	if t == nil {
		return nullable.NewNullNullable[openapi_types.Date]()
	}
	return nullable.NewNullableWithValue(dateOut(*t))
}

// dateIn converts a request date to a calendar date (00:00 UTC).
func dateIn(d openapi_types.Date) time.Time {
	y, m, day := d.Date()
	return time.Date(y, m, day, 0, 0, 0, 0, time.UTC)
}

// nullableTimeOut maps a nullable timestamp (UTC, RFC 3339).
func nullableTimeOut(t *time.Time) nullable.Nullable[time.Time] {
	if t == nil {
		return nullable.NewNullNullable[time.Time]()
	}
	return nullable.NewNullableWithValue(t.UTC())
}

// pageCursors returns the next/prev cursors of a page as JSON nullables.
func pageCursors[T any](p pagination.Page[T]) (next, prev nullable.Nullable[string]) {
	return nullableStr(p.NextCursor), nullableStr(p.PrevCursor)
}
