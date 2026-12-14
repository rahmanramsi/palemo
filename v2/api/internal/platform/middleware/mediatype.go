package middleware

import (
	"mime"
	"net/http"
	"strings"

	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

// RequireJSON rejects POST, PUT and PATCH requests under one of prefixes
// (e.g. "/api/v1") that carry a body whose Content-Type is not
// application/json (parameters such as charset=utf-8 are allowed) with 415
// unsupported_media_type. Requests without a body (Content-Length 0 and no
// Transfer-Encoding), e.g. POST /auth/logout, pass. It runs before the
// generated strict handlers, which do not check Content-Type themselves.
func RequireJSON(prefixes ...string) Middleware {
	return RequireJSONExcept(nil, nil, prefixes...)
}

// RequireJSONExcept is RequireJSON with exempt routes: requests whose mux
// pattern (match) is in exempt skip the check; their handler validates the
// media type itself (e.g. the raw .docx upload, 415 for other types).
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
	if r.ContentLength == 0 && len(r.TransferEncoding) == 0 {
		return false // no body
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
	if cs, ok := params["charset"]; ok && !strings.EqualFold(cs, "utf-8") {
		return false // JSON is UTF-8 (RFC 8259)
	}
	return true
}
