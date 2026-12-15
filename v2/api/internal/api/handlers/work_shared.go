package handlers

import (
	"time"

	"github.com/oapi-codegen/nullable"
	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

func nullableOf[T any](p *T) nullable.Nullable[T] {
	if p == nil {
		return nullable.NewNullNullable[T]()
	}
	return nullable.NewNullableWithValue(*p)
}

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

func dateOut(t time.Time) openapi_types.Date {
	return openapi_types.Date{Time: t.UTC()}
}

func nullableDateOut(t *time.Time) nullable.Nullable[openapi_types.Date] {
	if t == nil {
		return nullable.NewNullNullable[openapi_types.Date]()
	}
	return nullable.NewNullableWithValue(dateOut(*t))
}

func dateIn(d openapi_types.Date) time.Time {
	y, m, day := d.Date()
	return time.Date(y, m, day, 0, 0, 0, 0, time.UTC)
}

func nullableTimeOut(t *time.Time) nullable.Nullable[time.Time] {
	if t == nil {
		return nullable.NewNullNullable[time.Time]()
	}
	return nullable.NewNullableWithValue(t.UTC())
}

func pageCursors[T any](p pagination.Page[T]) (next, prev nullable.Nullable[string]) {
	return nullableStr(p.NextCursor), nullableStr(p.PrevCursor)
}
