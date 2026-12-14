// Package server composes the HTTP handler: platform middleware chain,
// /livez + /readyz, and (from phase 1) the generated /api/v1 routes. main and the
// HTTP security tests use the same composition so tests exercise the real
// middleware order.
package server

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"net/http"
	"strings"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/apicodec"
	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/auth"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/docx"
	"github.com/palemo/palemo/v2/api/internal/idempotency"
	"github.com/palemo/palemo/v2/api/internal/kpiimport"
	"github.com/palemo/palemo/v2/api/internal/platform/clientip"
	"github.com/palemo/palemo/v2/api/internal/platform/health"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/middleware"
	"github.com/palemo/palemo/v2/api/internal/platform/ratelimit"
	"github.com/palemo/palemo/v2/api/internal/web"
)

// APIBasePath is the server URL in openapi.yaml.
const APIBasePath = "/api/v1"

// Probe paths, outside APIBasePath and unauthenticated (openapi.yaml lists
// them with a path-level server "/").
const (
	LivezPath  = "/livez"
	ReadyzPath = "/readyz"
)

// Ecopa root routes (ECOPA.md §3, §13): outside /api/v1, hand-written
// handlers (handlers.EcopaRootHandlers), registered before the SPA fallback.
const (
	EcopaRedirectPath      = "/auth/ecopa/redirect"
	EcopaCallbackPath      = "/auth/ecopa/callback"
	EcopaWebhookPath       = "/webhooks/ecopa"
	OIDCBackchannelPath    = "/oidc/backchannel-logout"
	ecopaWebhookMaxBody    = 1 << 20  // 1 MiB (app.admin_bootstrap snapshots)
	oidcBackchannelMaxBody = 16 << 10 // 16 KiB
)

// EcopaRoutes are the root-route handlers (handlers.EcopaRootHandlers).
type EcopaRoutes interface {
	EcopaLoginRedirect(http.ResponseWriter, *http.Request)
	EcopaLoginCallback(http.ResponseWriter, *http.Request)
	EcopaWebhook(http.ResponseWriter, *http.Request)
	OIDCBackchannelLogout(http.ResponseWriter, *http.Request)
}

// DefaultHandlerTimeout is the per-request deadline when Options.HandlerTimeout is 0.
const DefaultHandlerTimeout = 10 * time.Second

// Options configures NewHandler.
type Options struct {
	Logger         *slog.Logger
	DB             health.Pinger     // pinged by /readyz
	Readiness      *health.Readiness // flipped by main on SIGTERM; nil = always ready
	TrustedOrigins []string          // extra origins for CrossOriginProtection
	MaxBodyBytes   int64             // global request body cap

	// HandlerTimeout is the default request deadline (DefaultHandlerTimeout when 0).
	HandlerTimeout time.Duration
	// RouteTimeouts overrides the deadline per mux pattern, e.g.
	// {"GET /api/v1/dashboard/overview": 20 * time.Second} for expensive
	// routes (PLAN §2c). Empty in wave 1.
	RouteTimeouts map[string]time.Duration

	// API implements the generated contract (handlers.New in production).
	// nil: /api/v1 routes are not registered (404 problem); only the route
	// parity test uses that.
	API gen.StrictServerInterface
	// Sessions resolves the session cookie into the principal (required when
	// API is set: NewHandler fails without it, so no route is ever served
	// without authentication).
	Sessions *auth.Service
	// Idempotency runs the Idempotency-Key protocol for operations that
	// declare the header (required when API is set).
	Idempotency *idempotency.Service
	// ClientIP resolves client IPs (TRUSTED_PROXY_CIDRS) for request IDs and
	// rate limits; nil trusts no proxy.
	ClientIP *clientip.Resolver
	// Limiter applies the rate-limit classes (nil disables rate limiting).
	Limiter *ratelimit.Limiter
	// EcopaRoot serves the Ecopa root routes (nil → they answer 404
	// not_found; only tests leave it nil).
	EcopaRoot EcopaRoutes
	// WebDistDir is the SPA build directory ("" = $WEB_DIST_DIR or
	// web.DefaultDir); missing → non-API paths answer 404 (phase 1b).
	WebDistDir string
	// EditorDir is the Wordcraft release served at /editor/ ("" =
	// $WORDCRAFT_DIR or web.DefaultEditorDir; scripts/fetch-wordcraft.sh);
	// missing → /editor/ answers 404 and the server still starts.
	EditorDir string
}

// documentUploadPattern is the raw .docx upload route (owner decision
// 2026-12-13 #3): exempt from the JSON-only check (the handler answers 415
// for other media types), body cap docx.MaxDocumentBytes, longer deadline.
const documentUploadPattern = "PUT " + APIBasePath + "/knowledge/{knowledge_id}/document"

// Excel import/export routes (package 5 R8/R9): the two POST routes take a
// raw .xlsx body (exempt from the JSON-only check, body cap
// kpiimport.MaxFileBytes); all four get handlers.ImportTimeout and the
// expensive rate-limit class.
const (
	importPreviewPattern  = "POST " + APIBasePath + "/divisions/{division_id}/imports/objectives/preview"
	importCommitPattern   = "POST " + APIBasePath + "/divisions/{division_id}/imports/objectives"
	importTemplatePattern = "GET " + APIBasePath + "/divisions/{division_id}/imports/objectives/template"
	importExportPattern   = "GET " + APIBasePath + "/divisions/{division_id}/exports/objectives"
)

var importPatterns = []string{importPreviewPattern, importCommitPattern, importTemplatePattern, importExportPattern}

// importOps are the operationIds of importPatterns (rate-limit class expensive).
var importOps = map[string]bool{"previewObjectiveImport": true, "commitObjectiveImport": true,
	"getObjectiveImportTemplate": true, "exportObjectives": true}

// NewHandler returns the fully wrapped root handler.
// Chain (outermost first): RequestID (trusted proxies only) → AccessLog →
// Recover → APISecurityHeaders → NoStore(/api/v1) → BodyLimit →
// RequireJSON(/api/v1, 415) → CrossOrigin → Deadline (per-route table) →
// Session (401 per policy; failed resolutions are rate limited per IP before
// the lookup) → RateLimit (login / telemetry / search / default) →
// router → [generated param binding → authz pre-check (403/404 per policy)
// → body decode → strict middlewares: request ctx → idempotency → authz
// guard → handler]. No CORS middleware: the web app is same-origin, so no
// Access-Control-* header is ever sent.
func NewHandler(o Options) (http.Handler, error) {
	logger := o.Logger
	if logger == nil {
		logger = slog.Default()
	}
	if o.API != nil && (o.Sessions == nil || o.Idempotency == nil) {
		return nil, errors.New("server: API requires Sessions and Idempotency")
	}
	if o.ClientIP == nil {
		o.ClientIP = clientip.New(nil)
	}
	router := newRouter(o, logger)
	if o.API != nil {
		if err := checkPolicies(router.Patterns()); err != nil {
			return nil, err
		}
	}
	if err := middleware.RouteTimeouts(o.RouteTimeouts).Validate(router.Patterns()); err != nil {
		return nil, err
	}

	// Webhook and back-channel logout are server-to-server (HMAC/JWT, no
	// cookies): exempt from CrossOriginProtection (ECOPA.md §3).
	crossOrigin, err := middleware.CrossOrigin(o.TrustedOrigins, "POST "+EcopaWebhookPath, "POST "+OIDCBackchannelPath)
	if err != nil {
		return nil, err
	}
	timeout := o.HandlerTimeout
	if timeout <= 0 {
		timeout = DefaultHandlerTimeout
	}
	routeTimeouts := maps.Clone(o.RouteTimeouts)
	if o.API != nil {
		if routeTimeouts == nil {
			routeTimeouts = middleware.RouteTimeouts{}
		}
		if _, set := routeTimeouts[documentUploadPattern]; !set {
			routeTimeouts[documentUploadPattern] = handlers.DocumentUploadTimeout
		}
		for _, pat := range importPatterns {
			if _, set := routeTimeouts[pat]; !set {
				routeTimeouts[pat] = handlers.ImportTimeout
			}
		}
	}
	var override func(*http.Request) (time.Duration, bool)
	if len(routeTimeouts) > 0 {
		override = func(r *http.Request) (time.Duration, bool) {
			d, ok := routeTimeouts[router.Pattern(r)]
			return d, ok
		}
	}
	mws := []middleware.Middleware{
		middleware.RequestIDTrusting(o.ClientIP),
		middleware.RecordRoute(router.Pattern),
		middleware.AccessLog(logger),
		middleware.Recover(logger),
		middleware.APISecurityHeaders(),
		middleware.NoStore(APIBasePath, "/auth/ecopa", EcopaWebhookPath, OIDCBackchannelPath),
		middleware.BodyLimitRoutes(o.MaxBodyBytes, router.Pattern, map[string]int64{
			documentUploadPattern: docx.MaxDocumentBytes,
			importPreviewPattern:  kpiimport.MaxFileBytes,
			importCommitPattern:   kpiimport.MaxFileBytes,
		}),
		middleware.RequireJSONExcept(router.Pattern, map[string]bool{
			documentUploadPattern: true, importPreviewPattern: true, importCommitPattern: true,
		}, APIBasePath),
		crossOrigin,
		middleware.Deadline(timeout, override),
	}
	if o.API != nil {
		ix := authz.NewPolicyIndex(APIBasePath)
		var fl auth.FailureLimit
		if o.Limiter != nil {
			// Pre-auth limit (per IP) on failed session resolutions; the
			// per-actor classes apply after authentication.
			byIP := ratelimit.ByIP(o.ClientIP)
			fl.Blocked = func(w http.ResponseWriter, r *http.Request) bool {
				return ratelimit.Blocked(w, r, o.Limiter, ratelimit.Unauthenticated, byIP(r))
			}
			fl.Charge = func(w http.ResponseWriter, r *http.Request) bool {
				return ratelimit.Check(w, r, o.Limiter, ratelimit.Unauthenticated, byIP(r))
			}
		}
		mws = append(mws, o.Sessions.Middleware(APIBasePath, ix, router.Pattern, logger, fl))
		if o.Limiter != nil {
			mws = append(mws, rateLimit(o.Limiter, o.ClientIP, ix, router.Pattern))
		}
	}
	spa := web.Wrap(router, router.Pattern, web.Options{Dir: o.WebDistDir, Logger: logger, ClientIP: o.ClientIP, APIPrefix: "/api",
		// Root server routes: unknown paths / wrong methods get a problem, never index.html.
		Reserved: []string{"/auth", "/oidc", "/webhooks", LivezPath, ReadyzPath}})
	editor := web.NewEditor(web.EditorOptions{Dir: o.EditorDir, Logger: logger, ClientIP: o.ClientIP})
	return middleware.Chain(web.Mount(web.EditorPrefix, editor, spa), mws...), nil
}

// rateLimit applies the rate-limit class of each API route (PLAN §2c):
// devLogin → login per IP; telemetry → per actor or IP; listPeople/listUsers
// with q → search per actor; everything else
// under /api/v1 → default per actor (or IP when anonymous). Probes and
// unmatched paths are not limited.
func rateLimit(l *ratelimit.Limiter, ips *clientip.Resolver, ix *authz.PolicyIndex, pattern func(*http.Request) string) middleware.Middleware {
	byIP, byActor := ratelimit.ByIP(ips), ratelimit.ByActorOrIP(ips)
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			pol, ok := ix.Lookup(pattern(r))
			if !ok {
				next.ServeHTTP(w, r)
				return
			}
			p, key := ratelimit.Default, byActor
			switch {
			case pol.OperationID == "devLogin":
				p, key = ratelimit.Login, byIP
			case pol.Action == authz.ActionTelemetry:
				p = ratelimit.Telemetry
			case pol.OperationID == "listProjectTypes":
				// Filter typeahead: one small indexed query, not an aggregate.
				if r.URL.Query().Has("q") {
					p = ratelimit.Search
				}
			case pol.Action == authz.ActionDashboardView || pol.Action == authz.ActionDashboardDivision,
				importOps[pol.OperationID]:
				p = ratelimit.Expensive
			case pol.OperationID == "getEcopaOnboarding" || pol.OperationID == "createEcopaWorkspace":
				p, key = ratelimit.SSO, byIP
			case searchOps[pol.OperationID] && r.URL.Query().Has("q"):
				p = ratelimit.Search
			}
			if ratelimit.Check(w, r, l, p, key(r)) {
				next.ServeHTTP(w, r)
			}
		})
	}
}

// searchOps are list operations rate limited as search when q is set
// (openapi.yaml /people, /users, /knowledge, /tasks, /me/tasks, /share-targets).
var searchOps = map[string]bool{"listPeople": true, "listUsers": true, "listKnowledge": true,
	"listTasks": true, "listMyTasks": true, "listShareTargets": true}

// checkPolicies fails startup when a registered API route has no policy.
func checkPolicies(patterns []string) error {
	ix := authz.NewPolicyIndex(APIBasePath)
	var missing []string
	for _, p := range patterns {
		if _, rest, _ := strings.Cut(p, " "); !strings.HasPrefix(rest, APIBasePath+"/") {
			continue
		}
		if _, ok := ix.Lookup(p); !ok {
			missing = append(missing, p)
		}
	}
	if len(missing) > 0 {
		return fmt.Errorf("server: routes without an authz policy: %s", strings.Join(missing, ", "))
	}
	return nil
}

// precheck is the generated per-route middleware (after parameter binding,
// before body decoding): it decides policies whose resource is known from
// the route alone (ResNone, ResDivisionPath, ResUserPath). ResHandler
// operations are decided by the handler (see guard).
func precheck(ix *authz.PolicyIndex, logger *slog.Logger) gen.MiddlewareFunc {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			pol, ok := ix.Lookup(r.Pattern)
			if !ok {
				httpx.WriteError(w, r, logger, fmt.Errorf("authz: no policy for %s", r.Pattern))
				return
			}
			if pol.Auth == authz.AuthNone || pol.Resource == authz.ResHandler {
				next.ServeHTTP(w, r)
				return
			}
			p, ok := authz.PrincipalFrom(r.Context())
			if !ok {
				if pol.Auth == authz.AuthOptional {
					next.ServeHTTP(w, r)
					return
				}
				httpx.WriteError(w, r, logger, auth.ErrNoSession)
				return
			}
			var res authz.Resource
			switch pol.Resource {
			case authz.ResDivisionPath:
				res.DivisionID, _ = uuid.Parse(r.PathValue("division_id"))
			case authz.ResUserPath:
				res.UserID, _ = uuid.Parse(r.PathValue("user_id"))
			}
			if err := authz.Decide(p, pol.Action, res).Err(); err != nil {
				httpx.WriteError(w, r, logger, err)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// guard is the strict middleware that enforces the policy declaration of
// every operation: unknown operation → 500; ResHandler operation that
// returned success without calling authz.Require → 500 (fail closed, logged).
func guard(logger *slog.Logger) gen.StrictMiddlewareFunc {
	return func(f gen.StrictHandlerFunc, operation string) gen.StrictHandlerFunc {
		id, pol, known := authz.ByStrictName(operation)
		return func(ctx context.Context, w http.ResponseWriter, r *http.Request, request any) (any, error) {
			if !known {
				return nil, fmt.Errorf("authz: operation %s has no policy", operation)
			}
			// Every operation gets a Check: it also records the divisions
			// written through authz.Require for the archive re-check in
			// handlers.Deps.InTx.
			c := &authz.Check{}
			resp, err := f(authz.WithCheck(ctx, c), w, r, request)
			if err == nil && pol.Resource == authz.ResHandler && !c.Done() {
				logger.ErrorContext(ctx, "handler returned without an authorization decision", slog.String("operation", id))
				return nil, fmt.Errorf("authz: %s did not call authz.Require", id)
			}
			return resp, err
		}
	}
}

// responseError maps strict handler errors; the 501 fallback is handled
// here because it is not a domain error kind.
func responseError(logger *slog.Logger) func(http.ResponseWriter, *http.Request, error) {
	mapped := apicodec.ResponseErrorHandler(logger)
	return func(w http.ResponseWriter, r *http.Request, err error) {
		if errors.Is(err, handlers.ErrNotImplemented) {
			httpx.WriteProblem(w, r, httpx.NewProblem(http.StatusNotImplemented, handlers.CodeNotImplemented,
				"This operation is not implemented yet."))
			return
		}
		mapped(w, r, err)
	}
}

// newRouter registers every route. It is separate from NewHandler so the
// route ↔ OpenAPI parity test inspects exactly what production registers.
func newRouter(o Options, logger *slog.Logger) *httpx.Router {
	router := httpx.NewRouter()
	router.Handle("GET "+LivezPath, health.Livez())
	router.Handle("GET "+ReadyzPath, health.Readyz(o.DB, o.Readiness, logger))
	registerEcopaRoot(router, o)

	if o.API != nil {
		apicodec.Install() // json/v2 + RejectUnknownMembers for generated body decoding
		// Strict middlewares: the last one is outermost.
		var mws []gen.StrictMiddlewareFunc
		mws = append(mws, guard(logger))
		if o.Idempotency != nil {
			mws = append(mws, o.Idempotency.Middleware())
		}
		// Outside the idempotency middleware: the import file is parsed
		// before its transaction is opened.
		mws = append(mws, handlers.ImportPreparse)
		mws = append(mws, handlers.WithRequest)
		strict := gen.NewStrictHandlerWithOptions(o.API, mws, gen.StrictHTTPServerOptions{
			RequestErrorHandlerFunc:  apicodec.RequestBodyErrorHandler(logger),
			ResponseErrorHandlerFunc: responseError(logger),
		})
		gen.HandlerWithOptions(strict, gen.StdHTTPServerOptions{
			BaseURL:    APIBasePath,
			BaseRouter: router,
			// The first entry runs last (innermost): RequiredMembers reads the
			// body after the policy precheck and the body limits.
			Middlewares: []gen.MiddlewareFunc{
				handlers.RequiredMembers(APIBasePath, logger),
				precheck(authz.NewPolicyIndex(APIBasePath), logger),
				handlers.OperationBodyLimits(APIBasePath),
				handlers.DocumentDeadlines(APIBasePath),
			},
			ErrorHandlerFunc: apicodec.ParamErrorHandler(logger),
		})
	}
	return router
}

// registerEcopaRoot registers the Ecopa root routes with their per-IP rate
// limit class and body cap. Session resolution, RequireJSON and the
// /api/v1 policy index do not apply to these paths (they are outside
// /api/v1); webhook and back-channel logout are also exempt from
// CrossOriginProtection (see NewHandler).
func registerEcopaRoot(router *httpx.Router, o Options) {
	var h EcopaRoutes = notConfiguredEcopa{}
	if o.EcopaRoot != nil {
		h = o.EcopaRoot
	}
	ips := o.ClientIP
	if ips == nil {
		ips = clientip.New(nil)
	}
	// serverToServer routes (webhook, back-channel logout) answer an
	// exceeded limit with 503 + Retry-After instead of 429: Ecopa treats
	// every 4xx as a permanent rejection and would drop the delivery.
	wrap := func(p ratelimit.Policy, maxBody int64, serverToServer bool, f http.HandlerFunc) http.Handler {
		byIP := ratelimit.ByIP(ips)
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if o.Limiter != nil {
				if serverToServer {
					d := o.Limiter.Allow(p, byIP(r))
					d.SetHeaders(w.Header())
					if !d.Allowed {
						prob := httpx.NewProblem(http.StatusServiceUnavailable, httpx.CodeUnavailable, "Too many requests. Try again later.")
						prob.RetryAfter = d.RetryAfter()
						httpx.WriteProblem(w, r, prob)
						return
					}
				} else if !ratelimit.Check(w, r, o.Limiter, p, byIP(r)) {
					return
				}
			}
			if maxBody > 0 && r.Body != nil && r.Body != http.NoBody {
				if r.ContentLength > maxBody {
					httpx.WriteProblem(w, r, httpx.NewProblem(http.StatusRequestEntityTooLarge, httpx.CodePayloadTooLarge, "Request body is too large."))
					return
				}
				r.Body = http.MaxBytesReader(w, r.Body, maxBody)
			}
			f(w, r)
		})
	}
	router.Handle("GET "+EcopaRedirectPath, wrap(ratelimit.SSO, 0, false, h.EcopaLoginRedirect))
	router.Handle("GET "+EcopaCallbackPath, wrap(ratelimit.SSO, 0, false, h.EcopaLoginCallback))
	router.Handle("POST "+EcopaWebhookPath, wrap(ratelimit.Webhook, ecopaWebhookMaxBody, true, h.EcopaWebhook))
	router.Handle("POST "+OIDCBackchannelPath, wrap(ratelimit.OIDCLogout, oidcBackchannelMaxBody, true, h.OIDCBackchannelLogout))
}

// notConfiguredEcopa answers 404 for every Ecopa root route (tests only).
type notConfiguredEcopa struct{}

func (notConfiguredEcopa) EcopaLoginRedirect(w http.ResponseWriter, r *http.Request) { notFound(w, r) }
func (notConfiguredEcopa) EcopaLoginCallback(w http.ResponseWriter, r *http.Request) { notFound(w, r) }
func (notConfiguredEcopa) EcopaWebhook(w http.ResponseWriter, r *http.Request)       { notFound(w, r) }
func (notConfiguredEcopa) OIDCBackchannelLogout(w http.ResponseWriter, r *http.Request) {
	notFound(w, r)
}

func notFound(w http.ResponseWriter, r *http.Request) {
	httpx.WriteProblem(w, r, httpx.NewProblem(http.StatusNotFound, httpx.CodeNotFound, "Not found."))
}
