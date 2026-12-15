package httpx

import (
	"errors"
	"reflect"
	"strconv"
	"strings"

	"encoding/json/jsontext"
	"encoding/json/v2"

	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
)

var errNullNotAllowed = errors.New("null is not allowed")

var errNullBody = apperr.New(apperr.ErrBadRequest, CodeMalformedJSON, "Request body must be a JSON object, not null.")

func RejectNulls(data []byte, dst any) error {
	t := reflect.TypeOf(dst)
	if t == nil {
		return nil
	}
	for t.Kind() == reflect.Pointer {
		t = t.Elem()
	}
	v := jsontext.Value(data)
	if v.Kind() == 'n' {
		if nullAllowed(t) {
			return nil
		}
		return errNullBody
	}
	return checkNulls(v, t, "")
}

func nullAllowed(t reflect.Type) bool {
	switch t.Kind() {
	case reflect.Map, reflect.Interface:
		return true
	}
	return false
}

func checkNulls(v jsontext.Value, t reflect.Type, ptr string) error {
	for t.Kind() == reflect.Pointer {
		t = t.Elem()
	}
	switch v.Kind() {
	case 'n':
		if nullAllowed(t) {
			return nil
		}
		return &json.SemanticError{JSONPointer: jsontext.Pointer(ptr), Err: errNullNotAllowed}
	case '{':
		if t.Kind() != reflect.Struct {
			return nil
		}
		fields := jsonFields(t)
		dec := jsontext.NewDecoder(strings.NewReader(string(v)))
		if _, err := dec.ReadToken(); err != nil {
			return err
		}
		for dec.PeekKind() != '}' {
			tok, err := dec.ReadToken()
			if err != nil {
				return err
			}
			nameCopiedBeforeTokIsVoided := tok.String()
			val, err := dec.ReadValue()
			if err != nil {
				return err
			}
			ft, ok := fields[nameCopiedBeforeTokIsVoided]
			if !ok {
				continue
			}
			if err := checkNulls(val, ft, ptr+"/"+escapePointer(nameCopiedBeforeTokIsVoided)); err != nil {
				return err
			}
		}
	case '[':
		if t.Kind() != reflect.Slice && t.Kind() != reflect.Array {
			return nil
		}
		dec := jsontext.NewDecoder(strings.NewReader(string(v)))
		if _, err := dec.ReadToken(); err != nil {
			return err
		}
		for i := 0; dec.PeekKind() != ']'; i++ {
			val, err := dec.ReadValue()
			if err != nil {
				return err
			}
			if err := checkNulls(val, t.Elem(), ptr+"/"+itoa(i)); err != nil {
				return err
			}
		}
	}
	return nil
}

func jsonFields(t reflect.Type) map[string]reflect.Type {
	out := make(map[string]reflect.Type, t.NumField())
	for i := range t.NumField() {
		f := t.Field(i)
		if !f.IsExported() {
			continue
		}
		name, _, _ := strings.Cut(f.Tag.Get("json"), ",")
		if name == "-" {
			continue
		}
		if name == "" {
			name = f.Name
		}
		out[name] = f.Type
	}
	return out
}

func escapePointer(s string) string {
	return strings.NewReplacer("~", "~0", "/", "~1").Replace(s)
}

func itoa(i int) string { return strconv.Itoa(i) }
