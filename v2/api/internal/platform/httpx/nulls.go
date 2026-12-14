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

// errNullNotAllowed is the cause of a SemanticError for an explicit null.
var errNullNotAllowed = errors.New("null is not allowed")

// errNullBody: a literal null request body (the decoder would leave the
// target zero and the request would look like an empty object).
var errNullBody = apperr.New(apperr.ErrBadRequest, CodeMalformedJSON, "Request body must be a JSON object, not null.")

// RejectNulls checks already-valid JSON data against the Go type of dst
// (the decode target) and rejects explicit nulls the contract does not
// allow: a null body, and null for a member whose Go type is a plain
// pointer, struct or slice. Nullable members are nullable.Nullable (a map
// type with nullable-type: true) or interfaces and accept null. Without
// this check json/v2 silently treats null as "absent" (PATCH no-op).
// Members unknown to the type are ignored (RejectUnknownMembers handles them).
// data must already have decoded successfully; a token error here is
// returned as is (classified as malformed JSON).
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
		if _, err := dec.ReadToken(); err != nil { // {
			return err
		}
		for dec.PeekKind() != '}' {
			tok, err := dec.ReadToken()
			if err != nil {
				return err
			}
			name := tok.String() // copy before the next decoder call voids tok
			val, err := dec.ReadValue()
			if err != nil {
				return err
			}
			ft, ok := fields[name]
			if !ok {
				continue
			}
			if err := checkNulls(val, ft, ptr+"/"+escapePointer(name)); err != nil {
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

// jsonFields maps JSON member names to field types (exported fields; tag
// name or Go name; "-" skipped).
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
