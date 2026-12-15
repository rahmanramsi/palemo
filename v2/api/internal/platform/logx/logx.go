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

const Redacted = "[REDACTED]"

var sensitiveKeys = map[string]struct{}{
	"authorization":                    {},
	"proxy-authorization":              {},
	"cookie":                           {},
	"set-cookie":                       {},
	"password":                         {},
	"token":                            {},
	"secret":                           {},
	"database_url":                     {},
	"idempotency-key":                  {},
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

var sensitiveParams = map[string]struct{}{
	"code":         {},
	"state":        {},
	"logout_token": {},
	"id_token":     {},
	"access_token": {},
	"token":        {},
}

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

func RedactQuery(raw string) string {
	v, err := url.ParseQuery(raw)
	if err != nil {
		return Redacted
	}
	return RedactValues(v).Encode()
}

func IsSensitive(key string) bool {
	_, ok := sensitiveKeys[strings.ToLower(key)]
	return ok
}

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

func ParseLevel(s string) (slog.Level, bool) {
	var l slog.Level
	if err := l.UnmarshalText([]byte(s)); err != nil {
		return 0, false
	}
	return l, true
}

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
		holderForOuterContextLogCalls := reqctx.InfoFrom(ctx)
		id, ok := reqctx.TenantID(ctx)
		if !ok {
			id, ok = holderForOuterContextLogCalls.Tenant()
		}
		if ok {
			r.AddAttrs(slog.String("tenant_id", id.String()))
		}
		if id, ok = reqctx.ActorID(ctx); !ok {
			id, ok = holderForOuterContextLogCalls.Actor()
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
