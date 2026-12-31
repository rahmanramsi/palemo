package httpx

import (
	"errors"
	"reflect"

	"encoding/json/jsontext"
	"encoding/json/v2"
)

var MarshalOptions = json.WithMarshalers(json.MarshalToFunc(marshalNullableWithoutFakeZeroValue))

var errUseDefaultEncoding = errors.ErrUnsupported

type nullableLike interface {
	IsNull() bool
	IsSpecified() bool
}

func marshalNullableWithoutFakeZeroValue(enc *jsontext.Encoder, n nullableLike) error {
	rv := reflect.Indirect(reflect.ValueOf(n))
	if rv.Kind() != reflect.Map || rv.Type().Key().Kind() != reflect.Bool {
		return errUseDefaultEncoding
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
