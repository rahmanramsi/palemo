package httpx

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"

	"encoding/json/v2"

	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/reqctx"
)

const ProblemContentType = "application/problem+json"

type Problem struct {
	Type      string              `json:"type"`
	Title     string              `json:"title"`
	Status    int                 `json:"status"`
	Detail    string              `json:"detail,omitempty"`
	Code      string              `json:"code"`
	RequestID string              `json:"request_id,omitempty"`
	Errors    []apperr.FieldError `json:"errors,omitempty"`

	RetryAfter int `json:"-"`
}

const (
	CodeNotFound           = "not_found"
	CodeMethodNotAllowed   = "method_not_allowed"
	CodeForbidden          = "forbidden"
	CodeUnauthenticated    = "unauthenticated"
	CodeConflict           = "conflict"
	CodeVersionMismatch    = "version_mismatch"
	CodePrecondition       = CodeVersionMismatch
	CodeValidation         = "validation_failed"
	CodeInvalidParameter   = "invalid_parameter"
	CodeBadRequest         = CodeInvalidParameter
	CodeInvalidCursor      = "invalid_cursor"
	CodeMalformedJSON      = "malformed_json"
	CodePayloadTooLarge    = "payload_too_large"
	CodeUnsupportedMedia   = "unsupported_media_type"
	CodeLengthRequired     = "length_required"
	CodeUnavailable        = "service_unavailable"
	CodeInternal           = "internal_error"
	CodeCrossOriginBlocked = "cross_origin_request"
	CodeRateLimited        = "rate_limited"

	CodeTimeout            = "timeout"
	CodeQueryTimeout       = "query_timeout"
	CodeTransactionTimeout = "transaction_timeout"
	CodeLockTimeout        = "lock_timeout"
)

const retryAfterSeconds = 1

func NewProblem(status int, code, detail string) Problem {
	return Problem{
		Type:   "about:blank",
		Title:  http.StatusText(status),
		Status: status,
		Code:   code,
		Detail: detail,
	}
}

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
		case p.isTemporarilyUnavailable():
			logger.WarnContext(r.Context(), "service unavailable", slog.Int("status", p.Status), slog.String("code", p.Code),
				slog.String("route", r.Pattern), slog.String("error", err.Error()))
		case p.isOperationalTimeout():
			logger.WarnContext(r.Context(), "request timed out", slog.Int("status", p.Status), slog.String("code", p.Code),
				slog.String("route", r.Pattern), slog.String("error", err.Error()))
		case p.Status >= http.StatusInternalServerError:
			logger.ErrorContext(r.Context(), "request failed", slog.Int("status", p.Status), slog.String("error", err.Error()))
		}
	}
	WriteProblem(w, r, p)
}

const StatusClientClosedRequest = 499

func ClientGone(r *http.Request) bool {
	return errors.Is(r.Context().Err(), context.Canceled)
}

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
	if p, ok := unavailableProblem(err); ok {
		return p
	}
	if p, ok := timeoutProblem(err); ok {
		return p
	}
	if isUnstorableText(err) {
		return NewProblem(http.StatusUnprocessableEntity, CodeValidation, "The text contains characters that cannot be stored.")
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
	case errors.Is(err, apperr.ErrLengthRequired):
		status, code = http.StatusLengthRequired, CodeLengthRequired
	default:
		return NewProblem(http.StatusInternalServerError, CodeInternal, "An unexpected error occurred.")
	}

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

func (p Problem) isTemporarilyUnavailable() bool {
	return p.RetryAfter > 0 && p.Code == CodeUnavailable
}

func (p Problem) isOperationalTimeout() bool { return p.RetryAfter > 0 }

func logWriteErr(ctx context.Context, err error) {
	if errors.Is(err, context.Canceled) {
		return
	}
	slog.DebugContext(ctx, "write response body", slog.String("error", err.Error()))
}
