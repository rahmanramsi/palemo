// Package httpx contains HTTP transport helpers shared by all handlers:
// RFC 9457 problem responses, the single domain-error → HTTP mapping,
// JSON encode/decode, and a ServeMux wrapper with problem 404/405 responses.
package httpx

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"

	"encoding/json/v2"

	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

// ProblemContentType is the RFC 9457 media type.
const ProblemContentType = "application/problem+json"

// Problem is an RFC 9457 problem details object with Palemo extensions.
// Type is "about:blank" and Title is the HTTP status phrase; clients branch on
// Code (stable) and translate user messages from it, not from Title/Detail.
type Problem struct {
	Type      string              `json:"type"`
	Title     string              `json:"title"`
	Status    int                 `json:"status"`
	Detail    string              `json:"detail,omitempty"`
	Code      string              `json:"code"`
	RequestID string              `json:"request_id,omitempty"`
	Errors    []apperr.FieldError `json:"errors,omitempty"`

	// RetryAfter, when > 0, is sent as the Retry-After header (seconds).
	RetryAfter int `json:"-"`
}

// Stable problem codes used by the platform layer. Every value here must be
// documented in openapi.yaml (components/responses descriptions); see
// TestProblemCodesDocumented.
const (
	CodeNotFound         = "not_found"
	CodeMethodNotAllowed = "method_not_allowed"
	CodeForbidden        = "forbidden"
	CodeUnauthenticated  = "unauthenticated"
	CodeConflict         = "conflict"
	// CodeVersionMismatch: If-Match does not match the current version (412).
	CodeVersionMismatch = "version_mismatch"
	// CodePrecondition is the 412 code; kept as an alias of CodeVersionMismatch.
	CodePrecondition = CodeVersionMismatch
	CodeValidation   = "validation_failed"
	// CodeInvalidParameter: bad query, path or header parameter (400).
	CodeInvalidParameter = "invalid_parameter"
	// CodeBadRequest is the default 400 code for apperr.ErrBadRequest without
	// a specific code; the contract documents it as invalid_parameter.
	CodeBadRequest = CodeInvalidParameter
	// CodeInvalidCursor: malformed, foreign-version or filter-mismatched cursor (400).
	CodeInvalidCursor      = "invalid_cursor"
	CodeMalformedJSON      = "malformed_json"
	CodePayloadTooLarge    = "payload_too_large"
	CodeUnsupportedMedia   = "unsupported_media_type"
	CodeUnavailable        = "service_unavailable"
	CodeInternal           = "internal_error"
	CodeCrossOriginBlocked = "cross_origin_request"
	// CodeRateLimited: 429 with Retry-After (see internal/platform/ratelimit).
	CodeRateLimited = "rate_limited"

	// Timeouts (PLAN §2c). All are retryable; none carries SQL text.
	CodeTimeout            = "timeout"             // request deadline exceeded (503)
	CodeQueryTimeout       = "query_timeout"       // SQLSTATE 57014 statement_timeout / query_canceled (503)
	CodeTransactionTimeout = "transaction_timeout" // SQLSTATE 25P03 / 25P04 (503)
	CodeLockTimeout        = "lock_timeout"        // SQLSTATE 55P03 lock_not_available (409)
)

// retryAfterSeconds is the Retry-After hint sent with timeout problems.
const retryAfterSeconds = 1

// NewProblem builds a problem for status/code/detail.
func NewProblem(status int, code, detail string) Problem {
	return Problem{
		Type:   "about:blank",
		Title:  http.StatusText(status),
		Status: status,
		Code:   code,
		Detail: detail,
	}
}

// WriteProblem writes p as application/problem+json, filling request_id from ctx.
func WriteProblem(w http.ResponseWriter, r *http.Request, p Problem) {
	if p.RequestID == "" {
		p.RequestID = reqctx.RequestID(r.Context())
	}
	if p.Type == "" {
		p.Type = "about:blank"
	}
	if p.Title == "" {
		p.Title = http.StatusText(p.Status)
	}
	h := w.Header()
	h.Set("Content-Type", ProblemContentType)
	h.Set("Cache-Control", "no-store")
	h.Del("Content-Length")
	h.Del("ETag")
	if p.RetryAfter > 0 {
		h.Set("Retry-After", strconv.Itoa(p.RetryAfter))
	}
	w.WriteHeader(p.Status)
	if r.Method == http.MethodHead {
		return
	}
	if err := json.MarshalWrite(w, p); err != nil {
		logWriteErr(r.Context(), err)
	}
}

// WriteError maps err to a problem response. This is the only place where
// domain errors become HTTP status codes. Unknown errors become a generic 500
// whose body never contains internal details; the cause is logged server-side.
//
// A request whose client went away (request context cancelled, not a
// deadline) is not a server failure: it is logged at INFO and answered with
// status 499 (nginx "client closed request") and no body, which nobody reads.
func WriteError(w http.ResponseWriter, r *http.Request, logger *slog.Logger, err error) {
	if ClientGone(r) {
		if logger != nil {
			logger.InfoContext(r.Context(), "request cancelled by client", slog.String("route", r.Pattern),
				slog.String("error", err.Error()))
		}
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(StatusClientClosedRequest)
		return
	}
	p := ProblemFor(err)
	if logger != nil {
		switch {
		case p.RetryAfter > 0: // timeouts: operational, not a bug
			logger.WarnContext(r.Context(), "request timed out", slog.Int("status", p.Status), slog.String("code", p.Code),
				slog.String("route", r.Pattern), slog.String("error", err.Error()))
		case p.Status >= http.StatusInternalServerError:
			logger.ErrorContext(r.Context(), "request failed", slog.Int("status", p.Status), slog.String("error", err.Error()))
		}
	}
	WriteProblem(w, r, p)
}

// StatusClientClosedRequest is the non-standard status (nginx 499) recorded
// when the client cancelled the request before the response was written.
const StatusClientClosedRequest = 499

// ClientGone reports whether r's context was cancelled by the client (or the
// server shutting down) rather than by a handler deadline.
func ClientGone(r *http.Request) bool {
	return errors.Is(r.Context().Err(), context.Canceled)
}

// ProblemFor converts an error to a problem without writing it.
func ProblemFor(err error) Problem {
	var (
		status int
		code   string
		detail string
	)

	if ve, ok := errors.AsType[*apperr.ValidationError](err); ok {
		p := NewProblem(http.StatusUnprocessableEntity, CodeValidation, "One or more fields are invalid.")
		p.Errors = ve.Fields
		return p
	}
	if _, ok := errors.AsType[*http.MaxBytesError](err); ok {
		return NewProblem(http.StatusRequestEntityTooLarge, CodePayloadTooLarge, "Request body is too large.")
	}
	if p, ok := timeoutProblem(err); ok {
		return p
	}

	switch {
	case errors.Is(err, apperr.ErrNotFound):
		status, code = http.StatusNotFound, CodeNotFound
	case errors.Is(err, apperr.ErrForbidden):
		status, code = http.StatusForbidden, CodeForbidden
	case errors.Is(err, apperr.ErrUnauthenticated):
		status, code = http.StatusUnauthorized, CodeUnauthenticated
	case errors.Is(err, apperr.ErrConflict), isUniqueViolation(err):
		status, code = http.StatusConflict, CodeConflict
	case errors.Is(err, apperr.ErrPrecondition):
		status, code = http.StatusPreconditionFailed, CodePrecondition
	case errors.Is(err, apperr.ErrValidation):
		status, code = http.StatusUnprocessableEntity, CodeValidation
	case errors.Is(err, apperr.ErrBadRequest):
		status, code = http.StatusBadRequest, CodeBadRequest
	case errors.Is(err, apperr.ErrUnsupportedMedia):
		status, code = http.StatusUnsupportedMediaType, CodeUnsupportedMedia
	case errors.Is(err, apperr.ErrUnavailable):
		status, code = http.StatusServiceUnavailable, CodeUnavailable
	default:
		return NewProblem(http.StatusInternalServerError, CodeInternal, "An unexpected error occurred.")
	}

	// A typed *apperr.Error may refine code/detail/fields with client-safe values.
	if ae, ok := errors.AsType[*apperr.Error](err); ok {
		if ae.Code != "" {
			code = ae.Code
		}
		detail = ae.Detail
		if len(ae.Fields) > 0 {
			p := NewProblem(status, code, detail)
			p.Errors = ae.Fields
			return p
		}
	}
	return NewProblem(status, code, detail)
}

func logWriteErr(ctx context.Context, err error) {
	if errors.Is(err, context.Canceled) {
		return
	}
	slog.DebugContext(ctx, "write response body", slog.String("error", err.Error()))
}
