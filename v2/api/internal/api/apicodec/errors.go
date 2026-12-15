package apicodec

import (
	"errors"
	"log/slog"
	"net/http"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

const (
	CodeInvalidParameter     = httpx.CodeInvalidParameter
	CodePreconditionRequired = "precondition_required"
)

func RequestBodyErrorHandler(logger *slog.Logger) func(http.ResponseWriter, *http.Request, error) {
	return func(w http.ResponseWriter, r *http.Request, err error) {
		httpx.WriteError(w, r, logger, httpx.ClassifyJSONDecodeError(err))
	}
}

func ResponseErrorHandler(logger *slog.Logger) func(http.ResponseWriter, *http.Request, error) {
	return func(w http.ResponseWriter, r *http.Request, err error) {
		httpx.WriteError(w, r, logger, err)
	}
}

func ParamErrorHandler(logger *slog.Logger) func(http.ResponseWriter, *http.Request, error) {
	return func(w http.ResponseWriter, r *http.Request, err error) {
		name, required := paramName(err)
		if logger != nil {
			logger.DebugContext(r.Context(), "request parameter rejected", slog.String("param", name), slog.String("error", err.Error()))
		}
		status, code, msg := http.StatusBadRequest, CodeInvalidParameter, "Parameter is missing or invalid."
		if required && http.CanonicalHeaderKey(name) == "If-Match" {
			status, code, msg = http.StatusPreconditionRequired, CodePreconditionRequired, "If-Match header is required."
		}
		p := httpx.NewProblem(status, code, msg)
		if name != "" {
			p.Errors = []apperr.FieldError{{Field: name, Code: code, Message: msg}}
		}
		httpx.WriteProblem(w, r, p)
	}
}

func paramName(err error) (string, bool) {
	if e, ok := errors.AsType[*gen.RequiredHeaderError](err); ok {
		return e.ParamName, true
	}
	if e, ok := errors.AsType[*gen.RequiredParamError](err); ok {
		return e.ParamName, true
	}
	if e, ok := errors.AsType[*gen.InvalidParamFormatError](err); ok {
		return e.ParamName, false
	}
	if e, ok := errors.AsType[*gen.TooManyValuesForParamError](err); ok {
		return e.ParamName, false
	}
	if e, ok := errors.AsType[*gen.UnmarshalingParamError](err); ok {
		return e.ParamName, false
	}
	if e, ok := errors.AsType[*gen.UnescapedCookieParamError](err); ok {
		return e.ParamName, false
	}
	return "", false
}
