// Package apperr defines transport-independent domain error kinds.
//
// Feature packages return (or wrap with %w) these errors; the HTTP layer maps
// them to RFC 9457 problem responses in exactly one place (httpx.WriteError).
// Cross-tenant access must be reported as ErrNotFound, never ErrForbidden, so
// the existence of another tenant's resource is not leaked.
package apperr

import (
	"errors"
	"strconv"
	"strings"
)

// Error kinds. Compare with errors.Is.
var (
	ErrNotFound         = errors.New("not found")
	ErrForbidden        = errors.New("forbidden")
	ErrUnauthenticated  = errors.New("unauthenticated")
	ErrConflict         = errors.New("conflict")
	ErrPrecondition     = errors.New("precondition failed")
	ErrValidation       = errors.New("validation failed")
	ErrBadRequest       = errors.New("bad request")
	ErrUnsupportedMedia = errors.New("unsupported media type")
	ErrUnavailable      = errors.New("service unavailable")
)

// Error attaches a stable machine-readable code and a client-safe detail to a
// kind. Detail is sent to clients verbatim, so it must never contain internal
// information (SQL, stack traces, identifiers of other tenants).
type Error struct {
	Kind   error  // one of the Err* kinds above
	Code   string // stable snake_case code for client logic, e.g. "self_review_forbidden"
	Detail string // safe, human-readable explanation
	Err    error  // optional underlying cause (logged, never sent to clients)
	// Fields optionally names the offending request parameters (problem
	// errors[]), e.g. a header or query parameter of a 400 invalid_parameter.
	Fields []FieldError
}

// New returns an *Error of the given kind.
func New(kind error, code, detail string) *Error {
	return &Error{Kind: kind, Code: code, Detail: detail}
}

// Wrap returns an *Error of the given kind wrapping cause.
func Wrap(kind error, code, detail string, cause error) *Error {
	return &Error{Kind: kind, Code: code, Detail: detail, Err: cause}
}

func (e *Error) Error() string {
	var b strings.Builder
	b.WriteString(e.Kind.Error())
	if e.Code != "" {
		b.WriteString(" (" + e.Code + ")")
	}
	if e.Detail != "" {
		b.WriteString(": " + e.Detail)
	}
	if e.Err != nil {
		b.WriteString(": " + e.Err.Error())
	}
	return b.String()
}

// Unwrap exposes both the kind and the cause to errors.Is/As.
func (e *Error) Unwrap() []error {
	if e.Err == nil {
		return []error{e.Kind}
	}
	return []error{e.Kind, e.Err}
}

// FieldError describes one invalid request field. Field uses the request's
// JSON member name (dotted path for nested members).
type FieldError struct {
	Field   string `json:"field"`
	Code    string `json:"code"`
	Message string `json:"message"`
}

// ValidationError is returned by hand-written request validators.
type ValidationError struct {
	Fields []FieldError
}

func (e *ValidationError) Error() string {
	if len(e.Fields) == 0 {
		return ErrValidation.Error()
	}
	parts := make([]string, 0, len(e.Fields))
	for _, f := range e.Fields {
		parts = append(parts, f.Field+": "+f.Code)
	}
	return ErrValidation.Error() + ": " + strings.Join(parts, ", ")
}

// Is makes errors.Is(err, ErrValidation) true for *ValidationError.
func (e *ValidationError) Is(target error) bool { return target == ErrValidation }

// Add appends a field error.
func (e *ValidationError) Add(field, code, message string) {
	e.Fields = append(e.Fields, FieldError{Field: field, Code: code, Message: message})
}

// OrNil returns e when it holds at least one field error, otherwise nil.
// It returns the untyped nil interface so callers can `return v.OrNil()`.
func (e *ValidationError) OrNil() error {
	if e == nil || len(e.Fields) == 0 {
		return nil
	}
	return e
}

// Index returns the field path of item i of array field: Index("weights", 2)
// = "weights[2]"; nest with ".": Index("tasks", 1)+".checklist" →
// Index(that, 0) = "tasks[1].checklist[0]". Every validator of array items
// MUST build its paths with this helper (openapi ProblemFieldError.field).
func Index(field string, i int) string {
	return field + "[" + strconv.Itoa(i) + "]"
}
