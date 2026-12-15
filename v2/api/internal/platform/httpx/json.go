package httpx

import (
	"errors"
	"io"
	"mime"
	"net/http"
	"strings"

	"encoding/json/jsontext"
	"encoding/json/v2"

	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
)

const DefaultMaxJSONBytes int64 = 64 << 10

func DecodeJSON(w http.ResponseWriter, r *http.Request, dst any, limit int64) error {
	if limit <= 0 {
		limit = DefaultMaxJSONBytes
	}
	if !isJSONContentType(r.Header.Get("Content-Type")) {
		return apperr.New(apperr.ErrUnsupportedMedia, CodeUnsupportedMedia, "Content-Type must be application/json.")
	}
	if declaredLengthExceedsLimitBeforeReading(r, limit) {
		return &http.MaxBytesError{Limit: limit}
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, limit))
	if err == nil {
		err = json.Unmarshal(data, dst, rejectMassAssignment)
	}
	if err == nil {
		err = RejectNulls(data, dst)
	}
	if err == nil {
		return nil
	}
	return decodeError(err)
}

var rejectMassAssignment = json.RejectUnknownMembers(true)

func declaredLengthExceedsLimitBeforeReading(r *http.Request, limit int64) bool {
	return r.ContentLength > limit
}

func decodeError(err error) error {
	if ae, ok := errors.AsType[*apperr.Error](err); ok {
		return ae
	}
	if mbe, ok := errors.AsType[*http.MaxBytesError](err); ok {
		return mbe
	}
	if errors.Is(err, io.ErrUnexpectedEOF) || errors.Is(err, io.EOF) {
		return apperr.Wrap(apperr.ErrBadRequest, CodeMalformedJSON, "Request body is empty or truncated.", err)
	}
	if se, ok := errors.AsType[*json.SemanticError](err); ok {
		field := pointerToField(se.JSONPointer)
		v := &apperr.ValidationError{}
		switch {
		case errors.Is(se.Err, json.ErrUnknownName):
			v.Add(field, "unknown_field", "Unknown field.")
		default:
			v.Add(field, "invalid_type", "Value has the wrong type or format.")
		}
		return v
	}
	return apperr.Wrap(apperr.ErrBadRequest, CodeMalformedJSON, "Request body is not valid JSON.", err)
}

func pointerToField(p jsontext.Pointer) string {
	var b strings.Builder
	for tok := range p.Tokens() {
		if isArrayIndex(tok) && b.Len() > 0 {
			b.WriteString("[" + tok + "]")
			continue
		}
		if b.Len() > 0 {
			b.WriteByte('.')
		}
		b.WriteString(tok)
	}
	return b.String()
}

func isArrayIndex(tok string) bool {
	if tok == "" {
		return false
	}
	for _, r := range tok {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}

func isJSONContentType(ct string) bool {
	if ct == "" {
		return false
	}
	mt, _, err := mime.ParseMediaType(ct)
	if err != nil {
		return false
	}
	return mt == "application/json" || (strings.HasPrefix(mt, "application/") && strings.HasSuffix(mt, "+json"))
}

func WriteJSON(w http.ResponseWriter, r *http.Request, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if r.Method == http.MethodHead {
		return
	}
	if err := json.MarshalWrite(w, v, MarshalOptions); err != nil {
		logWriteErr(r.Context(), err)
	}
}
