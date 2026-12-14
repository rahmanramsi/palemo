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

// DefaultMaxJSONBytes is the per-route JSON body limit used when a handler
// passes limit <= 0 (spec 05 §3.4: every payload has an explicit bound).
const DefaultMaxJSONBytes int64 = 64 << 10

// DecodeJSON decodes exactly one JSON value from the request body into dst.
//
//   - The body is wrapped in http.MaxBytesReader(limit); oversize → 413.
//   - Content-Type must be application/json (or +json); otherwise → 415.
//   - Unknown members are rejected (mass-assignment protection) → 422 with
//     errors[].field naming the member; type mismatches → 422.
//   - Malformed, empty, duplicate-name or trailing data → 400.
//
// The returned error is meant to be passed to WriteError as-is.
func DecodeJSON(w http.ResponseWriter, r *http.Request, dst any, limit int64) error {
	if limit <= 0 {
		limit = DefaultMaxJSONBytes
	}
	if !isJSONContentType(r.Header.Get("Content-Type")) {
		return apperr.New(apperr.ErrUnsupportedMedia, CodeUnsupportedMedia, "Content-Type must be application/json.")
	}
	// A declared length over the limit is rejected before reading, so the
	// answer is always 413 (the streaming decoder may otherwise fail earlier
	// on a type error and report 422/400 for an oversized body).
	if r.ContentLength > limit {
		return &http.MaxBytesError{Limit: limit}
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, limit))
	if err == nil {
		err = json.Unmarshal(data, dst, json.RejectUnknownMembers(true))
	}
	if err == nil {
		err = RejectNulls(data, dst)
	}
	if err == nil {
		return nil
	}
	return decodeError(err)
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
	// Syntactic errors (jsontext.SyntacticError), duplicate names, trailing data.
	return apperr.Wrap(apperr.ErrBadRequest, CodeMalformedJSON, "Request body is not valid JSON.", err)
}

// pointerToField converts an RFC 6901 pointer like /items/0/name to the
// contract field path items[0].name (openapi ProblemFieldError.field, same
// format as apperr.Index). Request bodies have no map members, so an all-digit
// token is always an array index.
func pointerToField(p jsontext.Pointer) string {
	var b strings.Builder
	for tok := range p.Tokens() {
		if isIndex(tok) && b.Len() > 0 {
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

func isIndex(tok string) bool {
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

// WriteJSON writes v as application/json with the given status.
// Encoding errors after headers are sent can only be logged.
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
