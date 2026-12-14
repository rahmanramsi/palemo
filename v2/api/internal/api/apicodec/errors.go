package apicodec

import (
	"errors"
	"log/slog"
	"net/http"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

// Problem codes for generated parameter binding errors (openapi.yaml).
const (
	CodeInvalidParameter     = httpx.CodeInvalidParameter
	CodePreconditionRequired = "precondition_required"
)

// RequestBodyErrorHandler is gen.StrictHTTPServerOptions.RequestErrorHandlerFunc:
// body decode failures become 400/413/422 problems (never the raw decoder
// text, which contains Go type names).
func RequestBodyErrorHandler(logger *slog.Logger) func(http.ResponseWriter, *http.Request, error) {
	return func(w http.ResponseWriter, r *http.Request, err error) {
		httpx.WriteError(w, r, logger, httpx.ClassifyJSONDecodeError(err))
	}
}

// ResponseErrorHandler is gen.StrictHTTPServerOptions.ResponseErrorHandlerFunc:
// errors returned by strict handlers go through the single domain → HTTP
// mapping (unknown errors → 500 without detail, cause logged).
func ResponseErrorHandler(logger *slog.Logger) func(http.ResponseWriter, *http.Request, error) {
	return func(w http.ResponseWriter, r *http.Request, err error) {
		httpx.WriteError(w, r, logger, err)
	}
}

// ParamErrorHandler is gen.StdHTTPServerOptions.ErrorHandlerFunc: path,
// query and header binding failures become 400 invalid_parameter problems
// naming the parameter; a missing If-Match is 428 precondition_required
// (openapi.yaml). The binder's error text is not sent to the client.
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

// paramName extracts the parameter name from a generated binding error and
// reports whether the error means "required but missing".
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
