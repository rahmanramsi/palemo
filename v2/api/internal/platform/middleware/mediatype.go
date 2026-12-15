package middleware

import (
	"mime"
	"net/http"
	"strings"

	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

func RequireJSON(prefixes ...string) Middleware {
	return RequireJSONExcept(nil, nil, prefixes...)
}

func RequireJSONExcept(match func(*http.Request) string, exempt map[string]bool, prefixes ...string) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if needsJSONCheck(r, prefixes) && !isJSON(r.Header.Get("Content-Type")) &&
				(match == nil || !exempt[match(r)]) {
				httpx.WriteProblem(w, r, httpx.NewProblem(http.StatusUnsupportedMediaType, httpx.CodeUnsupportedMedia,
					"Content-Type must be application/json."))
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func needsJSONCheck(r *http.Request, prefixes []string) bool {
	switch r.Method {
	case http.MethodPost, http.MethodPut, http.MethodPatch:
	default:
		return false
	}
	if hasNoBody(r) {
		return false
	}
	for _, p := range prefixes {
		if rest, ok := strings.CutPrefix(r.URL.Path, p); ok && (rest == "" || rest[0] == '/') {
			return true
		}
	}
	return false
}

func isJSON(ct string) bool {
	if ct == "" {
		return false
	}
	mt, params, err := mime.ParseMediaType(ct)
	if err != nil || mt != "application/json" {
		return false
	}
	if cs, ok := params["charset"]; ok && !isRFC8259JSONCharset(cs) {
		return false
	}
	return true
}

func hasNoBody(r *http.Request) bool {
	return r.ContentLength == 0 && len(r.TransferEncoding) == 0
}

func isRFC8259JSONCharset(charset string) bool {
	return strings.EqualFold(charset, "utf-8")
}
