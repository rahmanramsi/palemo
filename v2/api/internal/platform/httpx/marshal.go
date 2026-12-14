package httpx

import (
	"errors"
	"reflect"

	"encoding/json/jsontext"
	"encoding/json/v2"
)

// MarshalOptions are applied to every JSON response written by this package
// and by the generated API code (internal/api/apicodec). Use them whenever a
// response value is marshalled with encoding/json/v2.
var MarshalOptions = json.WithMarshalers(json.MarshalToFunc(marshalNullable))

// nullableLike matches github.com/oapi-codegen/nullable.Nullable[T]
// (map[bool]T: nil/empty = unspecified, {false: _} = null, {true: v} = value)
// without importing it, so the fix covers every T.
type nullableLike interface {
	IsNull() bool
	IsSpecified() bool
}

// marshalNullable fixes the json/v2 + nullable.Nullable trap: Nullable only
// implements the v1 MarshalJSON, which for an unspecified (nil) value encodes
// the zero T ("" for strings, "0001-01-01T00:00:00Z" for times). Here
// unspecified and null both encode as JSON null — so a field tagged
// omitempty is omitted and an untagged one is null, never a fake zero value —
// and a set value is encoded with json/v2 and the caller's options.
func marshalNullable(enc *jsontext.Encoder, n nullableLike) error {
	// json/v2 passes interface-typed marshalers a pointer to the value.
	rv := reflect.Indirect(reflect.ValueOf(n))
	if rv.Kind() != reflect.Map || rv.Type().Key().Kind() != reflect.Bool {
		return errors.ErrUnsupported // some other type with the same method set: default encoding
	}
	if !n.IsSpecified() || n.IsNull() {
		return enc.WriteToken(jsontext.Null)
	}
	v := rv.MapIndex(reflect.ValueOf(true))
	if !v.IsValid() {
		return enc.WriteToken(jsontext.Null)
	}
	return json.MarshalEncode(enc, v.Interface())
}
