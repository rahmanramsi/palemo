package handlers

import (
	"context"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/docx"
	"github.com/palemo/palemo/v2/api/internal/kpiimport"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

// Telemetry (PLAN §2a "Kebutuhan web client"): browser error reports and
// allowlisted journey events. There is no table for either in the schema,
// so both are written as structured log records only (request_id,
// tenant_id and actor_id are added by the context log handler). Nothing is
// persisted; the rate-limit class "telemetry" is applied by the server
// (per actor, or per client IP when there is no session).

// Per-operation request body limits from openapi.yaml (413 when exceeded).
// Every other generated operation is limited to httpx.DefaultMaxJSONBytes
// (64 KiB). Overrides exist only where the request schema's maxLength /
// maxItems bounds allow a legitimate body above 64 KiB (worst case 4 bytes
// per character), or where the contract sets a tighter limit.
var operationBodyLimits = map[string]int64{
	"reportClientError": 16 << 10,
	"recordEvent":       4 << 10,
	// Template structure (100 tasks x 30 checklist items, bounded in the schema;
	// openapi.yaml: 256 KiB for create and update).
	"createProjectTemplate": 256 << 10,
	"updateProjectTemplate": 256 << 10,
	// Knowledge body ≤ 64 KiB raw Markdown; JSON escaping can grow it (openapi.yaml: 192 KiB).
	"createKnowledge": 192 << 10,
	"updateKnowledge": 192 << 10,
	// description ≤ 10 000 chars + up to 200 checklist items x 500 chars:
	// ~113 KB ASCII, ~444 KB in 4-byte UTF-8.
	"createTask": 512 << 10,
	// Raw .docx/.docm upload (owner decision 2026-12-13 #3; openapi.yaml: 50 MiB).
	DocumentUploadOperation: docx.MaxDocumentBytes,
	// Raw .xlsx import (package 5; openapi.yaml: 10 MiB). The server's global
	// BodyLimitRoutes must allow the same size for these two routes.
	"previewObjectiveImport": kpiimport.MaxFileBytes,
	"commitObjectiveImport":  kpiimport.MaxFileBytes,
}

// operationBodyLimit returns the body limit for a generated operation.
func operationBodyLimit(operationID string) int64 {
	if limit, ok := operationBodyLimits[operationID]; ok {
		return limit
	}
	return httpx.DefaultMaxJSONBytes
}

// OperationBodyLimits is a generated-route middleware (runs after routing,
// before body decoding) that applies the per-operation body limits
// (operationBodyLimits, default httpx.DefaultMaxJSONBytes), tighter than
// the global BodyLimit. basePath is the API base path.
func OperationBodyLimits(basePath string) func(http.Handler) http.Handler {
	ix := authz.NewPolicyIndex(basePath)
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if pol, ok := ix.Lookup(r.Pattern); ok {
				limit := operationBodyLimit(pol.OperationID)
				if r.ContentLength > limit {
					httpx.WriteProblem(w, r, httpx.NewProblem(http.StatusRequestEntityTooLarge, httpx.CodePayloadTooLarge, "Request body is too large."))
					return
				}
				if r.Body != nil && r.Body != http.NoBody {
					r.Body = http.MaxBytesReader(w, r.Body, limit)
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}

// reportClientError and recordEvent are methods of MeHandlers (the web
// worker's area struct, see api.go) so no new area has to be composed.

// Log limits: what is logged is a further-truncated, scrubbed copy of the
// (already contract-bounded) report.
const (
	logStackMaxRunes = 4000
	logStackMaxLines = 40
)

var (
	reEmail      = regexp.MustCompile(`[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}`)
	reURLQuery   = regexp.MustCompile(`([?#])[^\s"'()<>]*`)
	reLongDigits = regexp.MustCompile(`\d{9,}`) // phone / ID numbers
	reUUID       = regexp.MustCompile(`(?i)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}`)
	rePropName   = regexp.MustCompile(`^[a-z][a-z0-9_]{0,39}$`)
	reRequestID  = regexp.MustCompile(`^[A-Za-z0-9._:\-]{1,128}$`)
)

// scrub removes data that could identify a person from free text written by
// the browser: e-mail addresses, long digit runs, and URL query strings or
// fragments (which may carry tokens or search terms). Best effort; the
// contract already forbids personal data in these fields.
func scrub(s string) string {
	s = reEmail.ReplaceAllString(s, "[email]")
	s = reURLQuery.ReplaceAllString(s, "$1[redacted]")
	return reLongDigits.ReplaceAllString(s, "[number]")
}

// scrubRoute keeps only the path of a route and replaces ids with ":id".
func scrubRoute(s string) string {
	if i := strings.IndexAny(s, "?#"); i >= 0 {
		s = s[:i]
	}
	s = reUUID.ReplaceAllString(s, ":id")
	return scrub(s)
}

func truncateRunes(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	r := []rune(s)
	return string(r[:n]) + "…"
}

func truncateLines(s string, n int) string {
	lines := strings.SplitN(s, "\n", n+1)
	if len(lines) <= n {
		return s
	}
	return strings.Join(lines[:n], "\n") + "\n…"
}

// checkLen validates JSON Schema maxLength (code points) and minLength.
func checkLen(v *apperr.ValidationError, field, s string, minLen, maxLen int) {
	n := utf8.RuneCountInString(s)
	switch {
	case !utf8.ValidString(s):
		v.Add(field, "invalid_format", "Value must be valid UTF-8.")
	case n < minLen:
		v.Add(field, "required", "Value is required.")
	case n > maxLen:
		v.Add(field, "too_long", "Value is too long.")
	}
}

// ReportClientError accepts a browser error report (session optional so the
// login page can report). Stored as a structured log record only.
func (h *MeHandlers) ReportClientError(ctx context.Context, req gen.ReportClientErrorRequestObject) (gen.ReportClientErrorResponseObject, error) {
	if req.Body == nil {
		return nil, apperr.New(apperr.ErrBadRequest, httpx.CodeMalformedJSON, "Request body is required.")
	}
	b := req.Body
	var v apperr.ValidationError
	checkLen(&v, "message", b.Message, 1, 1000)
	checkLen(&v, "route", b.Route, 0, 500)
	checkLen(&v, "app_version", b.AppVersion, 0, 64)
	errorName, _ := b.ErrorName.Get()
	checkLen(&v, "error_name", errorName, 0, 200)
	stack, _ := b.Stack.Get()
	checkLen(&v, "stack", stack, 0, 8000)
	lastReqID, _ := b.LastRequestId.Get()
	checkLen(&v, "last_request_id", lastReqID, 0, 128)
	if lastReqID != "" && !reRequestID.MatchString(lastReqID) {
		v.Add("last_request_id", "invalid_format", "Not a request id.")
	}
	if b.OccurredAt.IsZero() {
		v.Add("occurred_at", "required", "Value is required.")
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}

	attrs := []slog.Attr{
		slog.String("message", scrub(b.Message)),
		slog.String("route", scrubRoute(b.Route)),
		slog.String("app_version", scrub(b.AppVersion)),
		slog.Time("occurred_at", b.OccurredAt.UTC()),
		slog.Bool("authenticated", isAuthenticated(ctx)),
	}
	if errorName != "" {
		attrs = append(attrs, slog.String("error_name", scrub(errorName)))
	}
	if stack != "" {
		attrs = append(attrs, slog.String("stack", truncateRunes(truncateLines(scrub(stack), logStackMaxLines), logStackMaxRunes)))
	}
	if lastReqID != "" {
		attrs = append(attrs, slog.String("last_request_id", lastReqID))
	}
	h.logger().LogAttrs(ctx, slog.LevelWarn, "client error reported", slog.String("kind", "client_error"), slog.GroupAttrs("client_error", attrs...))
	return gen.ReportClientError202Response{Headers: gen.AcceptedResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// RecordEvent accepts an allowlisted journey event (authenticated). Stored
// as a structured log record only.
func (h *MeHandlers) RecordEvent(ctx context.Context, req gen.RecordEventRequestObject) (gen.RecordEventResponseObject, error) {
	if req.Body == nil {
		return nil, apperr.New(apperr.ErrBadRequest, httpx.CodeMalformedJSON, "Request body is required.")
	}
	b := req.Body
	var v apperr.ValidationError
	if !b.Name.Valid() {
		v.Add("name", "not_allowed", "Unknown event name.")
	}
	if b.OccurredAt.IsZero() {
		v.Add("occurred_at", "required", "Value is required.")
	}
	var props []slog.Attr
	if b.Properties != nil {
		if len(*b.Properties) > 10 {
			v.Add("properties", "too_many", "At most 10 properties.")
		}
		for k, val := range *b.Properties {
			if !rePropName.MatchString(k) {
				v.Add("properties", "invalid_format", "Property names must match ^[a-z][a-z0-9_]{0,39}$.")
				continue
			}
			checkLen(&v, "properties."+k, val, 0, 200)
			if k == "route" {
				props = append(props, slog.String(k, scrubRoute(val)))
			} else {
				props = append(props, slog.String(k, scrub(val)))
			}
		}
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	h.logger().LogAttrs(ctx, slog.LevelInfo, "journey event", slog.String("kind", "journey_event"),
		slog.String("event", string(b.Name)),
		slog.Time("occurred_at", b.OccurredAt.UTC()),
		slog.Time("received_at", time.Now().UTC()),
		slog.GroupAttrs("properties", props...))
	return gen.RecordEvent202Response{Headers: gen.AcceptedResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *MeHandlers) logger() *slog.Logger {
	if h.Logger != nil {
		return h.Logger
	}
	return slog.Default()
}

func isAuthenticated(ctx context.Context) bool {
	_, ok := authz.PrincipalFrom(ctx)
	return ok
}
