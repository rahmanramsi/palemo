// Package logx builds the application's slog JSON logger.
//
// The handler enriches every record with request_id, tenant_id and actor_id
// taken from the context (use logger.InfoContext(ctx, ...)), and redacts
// attributes whose key names a secret-bearing header or field.
package logx

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"

	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

// Redacted is the replacement value for sensitive attributes.
const Redacted = "[REDACTED]"

// sensitiveKeys are matched case-insensitively against attribute keys
// (including keys nested in groups).
var sensitiveKeys = map[string]struct{}{
	"authorization":       {},
	"proxy-authorization": {},
	"cookie":              {},
	"set-cookie":          {},
	"password":            {},
	"token":               {},
	"secret":              {},
	"database_url":        {},
	"idempotency-key":     {},
	// Phase 8 (Ecopa, ECOPA.md §9). The attribute key "code" is reserved for
	// problem codes and is NOT redacted: never log an OAuth authorization code
	// under "code" (use "authorization_code", which is redacted).
	"x-ecopa-registration-token":       {},
	"x-ecopa-signature":                {},
	"authorization_code":               {},
	"state":                            {},
	"oidc_state":                       {},
	"binding":                          {},
	"code_verifier":                    {},
	"logout_token":                     {},
	"id_token":                         {},
	"access_token":                     {},
	"refresh_token":                    {},
	"client_secret":                    {},
	"api_token":                        {},
	"webhook_secret":                   {},
	"key_integration":                  {},
	"registration_verification_secret": {},
	"registration_code":                {},
	"secret_keys":                      {},
	"palemo_secret_keys":               {},
}

// sensitiveParams are query/form parameters redacted by RedactValues (OAuth
// callback and back-channel logout parameters).
var sensitiveParams = map[string]struct{}{
	"code":         {},
	"state":        {},
	"logout_token": {},
	"id_token":     {},
	"access_token": {},
	"token":        {},
}

// RedactHeaders returns a copy of h with every sensitive header value
// replaced by Redacted (Authorization, Cookie, Set-Cookie,
// X-Ecopa-Registration-Token, X-Ecopa-Signature, …). Logging an http.Header
// attribute through a logger from New applies it automatically.
func RedactHeaders(h http.Header) http.Header {
	out := make(http.Header, len(h))
	for k, v := range h {
		if IsSensitive(k) {
			out[k] = []string{Redacted}
			continue
		}
		out[k] = append([]string(nil), v...)
	}
	return out
}

// RedactValues returns a copy of v with OAuth/OIDC parameters (code, state,
// logout_token, tokens) and sensitive keys replaced by Redacted. Logging a
// url.Values attribute through a logger from New applies it automatically.
func RedactValues(v url.Values) url.Values {
	out := make(url.Values, len(v))
	for k, vals := range v {
		lk := strings.ToLower(k)
		if _, ok := sensitiveParams[lk]; ok || IsSensitive(k) {
			out[k] = []string{Redacted}
			continue
		}
		out[k] = append([]string(nil), vals...)
	}
	return out
}

// RedactQuery is RedactValues for a raw query string (unparseable → Redacted).
func RedactQuery(raw string) string {
	v, err := url.ParseQuery(raw)
	if err != nil {
		return Redacted
	}
	return RedactValues(v).Encode()
}

// IsSensitive reports whether an attribute or header with this name must be redacted.
func IsSensitive(key string) bool {
	_, ok := sensitiveKeys[strings.ToLower(key)]
	return ok
}

// New returns a JSON logger writing to w at the given level.
func New(w io.Writer, level slog.Level) *slog.Logger {
	h := slog.NewJSONHandler(w, &slog.HandlerOptions{
		Level: level,
		ReplaceAttr: func(_ []string, a slog.Attr) slog.Attr {
			if IsSensitive(a.Key) {
				return slog.String(a.Key, Redacted)
			}
			if a.Value.Kind() == slog.KindAny {
				switch v := a.Value.Any().(type) {
				case http.Header:
					return slog.Any(a.Key, RedactHeaders(v))
				case url.Values:
					return slog.Any(a.Key, RedactValues(v))
				case *url.URL:
					if v != nil && v.RawQuery != "" {
						u := *v
						u.RawQuery = RedactQuery(v.RawQuery)
						return slog.String(a.Key, u.String())
					}
				}
			}
			return a
		},
	})
	return slog.New(&contextHandler{next: h})
}

// ParseLevel converts debug|info|warn|error into a slog.Level.
func ParseLevel(s string) (slog.Level, bool) {
	var l slog.Level
	if err := l.UnmarshalText([]byte(s)); err != nil {
		return 0, false
	}
	return l, true
}

// contextHandler adds request-scoped identifiers from ctx to each record.
type contextHandler struct {
	next slog.Handler
}

func (h *contextHandler) Enabled(ctx context.Context, l slog.Level) bool {
	return h.next.Enabled(ctx, l)
}

func (h *contextHandler) Handle(ctx context.Context, r slog.Record) error {
	if ctx != nil {
		if id := reqctx.RequestID(ctx); id != "" {
			r.AddAttrs(slog.String("request_id", id))
		}
		// Context values win; the per-request Info holder covers log calls
		// made with an outer context (access log, panic recovery).
		info := reqctx.InfoFrom(ctx)
		id, ok := reqctx.TenantID(ctx)
		if !ok {
			id, ok = info.Tenant()
		}
		if ok {
			r.AddAttrs(slog.String("tenant_id", id.String()))
		}
		if id, ok = reqctx.ActorID(ctx); !ok {
			id, ok = info.Actor()
		}
		if ok {
			r.AddAttrs(slog.String("actor_id", id.String()))
		}
	}
	return h.next.Handle(ctx, r)
}

func (h *contextHandler) WithAttrs(attrs []slog.Attr) slog.Handler {
	return &contextHandler{next: h.next.WithAttrs(attrs)}
}

func (h *contextHandler) WithGroup(name string) slog.Handler {
	return &contextHandler{next: h.next.WithGroup(name)}
}
