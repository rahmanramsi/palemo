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

	"github.com/palemo/palemo/api/internal/api/apicodec"
	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/auth"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/idempotency"
	"github.com/palemo/palemo/api/internal/kpiimport"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/clientip"
	"github.com/palemo/palemo/api/internal/platform/config"
	"github.com/palemo/palemo/api/internal/platform/health"
	"github.com/palemo/palemo/api/internal/platform/httpx"
	"github.com/palemo/palemo/api/internal/platform/middleware"
	"github.com/palemo/palemo/api/internal/platform/ratelimit"
	"github.com/palemo/palemo/api/internal/web"
)

const APIBasePath = "/api/v1"

const (
	LivezPath  = "/livez"
	ReadyzPath = "/readyz"
)

const (
	EcopaRedirectPath      = "/auth/ecopa/redirect"
	EcopaCallbackPath      = "/auth/ecopa/callback"
	EcopaWebhookPath       = "/webhooks/ecopa"
	OIDCBackchannelPath    = "/oidc/backchannel-logout"
	ecopaWebhookMaxBody    = 1 << 20
	oidcBackchannelMaxBody = 16 << 10
)

type EcopaRoutes interface {
	EcopaLoginRedirect(http.ResponseWriter, *http.Request)
	EcopaLoginCallback(http.ResponseWriter, *http.Request)
	EcopaWebhook(http.ResponseWriter, *http.Request)
	OIDCBackchannelLogout(http.ResponseWriter, *http.Request)
}

const DefaultHandlerTimeout = 10 * time.Second

type Options struct {
	Logger         *slog.Logger
	DB             health.Pinger
	Readiness      *health.Readiness
	TrustedOrigins []string
	MaxBodyBytes   int64
	UploadMaxBytes int64

	HandlerTimeout time.Duration
	RouteTimeouts  map[string]time.Duration

	API         gen.StrictServerInterface
	Sessions    *auth.Service
	Idempotency *idempotency.Service
	ClientIP    *clientip.Resolver
	Limiter     *ratelimit.Limiter
	EcopaRoot   EcopaRoutes
	WebDistDir  string

	Stream http.Handler
}

const StreamPattern = "GET " + APIBasePath + "/stream"

const (
	importPreviewPattern  = "POST " + APIBasePath + "/divisions/{division_id}/imports/objectives/preview"
	importCommitPattern   = "POST " + APIBasePath + "/divisions/{division_id}/imports/objectives"
	importTemplatePattern = "GET " + APIBasePath + "/divisions/{division_id}/imports/objectives/template"
	importExportPattern   = "GET " + APIBasePath + "/divisions/{division_id}/exports/objectives"
)

var importPatterns = []string{importPreviewPattern, importCommitPattern, importTemplatePattern, importExportPattern}

var importOpsRateLimitedAsExpensive = map[string]bool{"previewObjectiveImport": true, "commitObjectiveImport": true,
	"getObjectiveImportTemplate": true, "exportObjectives": true}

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

	serverToServerRoutesWithoutCookies := []string{"POST " + EcopaWebhookPath, "POST " + OIDCBackchannelPath}
	crossOrigin, err := middleware.CrossOrigin(o.TrustedOrigins, serverToServerRoutesWithoutCookies...)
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
		for pat, limit := range handlers.KnowledgeDocumentRoutes(APIBasePath).Timeouts {
			if _, set := routeTimeouts[pat]; !set {
				routeTimeouts[pat] = limit
			}
		}
		for _, pat := range importPatterns {
			if _, set := routeTimeouts[pat]; !set {
				routeTimeouts[pat] = handlers.ImportTimeout
			}
		}
		uploads, downloads := handlers.FileTransferPatterns(APIBasePath)
		for _, pat := range append(uploads, downloads...) {
			if _, set := routeTimeouts[pat]; !set {
				routeTimeouts[pat] = handlers.FileTransferTimeout
			}
		}
	}
	override := func(r *http.Request) (time.Duration, bool) {
		pat := router.Pattern(r)
		if pat == StreamPattern {
			return 0, true
		}
		d, ok := routeTimeouts[pat]
		return d, ok
	}
	mws := []middleware.Middleware{
		middleware.RequestIDTrusting(o.ClientIP),
		middleware.RecordRoute(router.Pattern),
		middleware.AccessLog(logger),
		middleware.Recover(logger),
		middleware.SecurityHeaders(o.ClientIP),
		middleware.NoStore(APIBasePath, "/auth/ecopa", EcopaWebhookPath, OIDCBackchannelPath),
		middleware.BodyLimitRoutes(o.MaxBodyBytes, router.Pattern, rawBodyLimits(o.UploadMaxBytes)),
		middleware.RequireJSONExcept(router.Pattern, rawBodyRoutes(), APIBasePath),
		crossOrigin,
		middleware.Deadline(timeout, override),
	}
	var failedSessionLimitPerIP auth.FailureLimit
	if o.API != nil {
		ix := authz.NewPolicyIndex(APIBasePath)
		if o.Limiter != nil {
			byIP := ratelimit.ByIP(o.ClientIP)
			failedSessionLimitPerIP.Blocked = func(w http.ResponseWriter, r *http.Request) bool {
				return ratelimit.Blocked(w, r, o.Limiter, ratelimit.Unauthenticated, byIP(r))
			}
			failedSessionLimitPerIP.Charge = func(w http.ResponseWriter, r *http.Request) bool {
				return ratelimit.Check(w, r, o.Limiter, ratelimit.Unauthenticated, byIP(r))
			}
		}
		mws = append(mws, o.Sessions.Middleware(APIBasePath, ix, router.Pattern, logger, failedSessionLimitPerIP))
		if o.Limiter != nil {
			mws = append(mws, rateLimit(o.Limiter, o.ClientIP, ix, router.Pattern))
		}
	}
	rootRoutesAnsweredWithProblemNotIndexHTML := []string{"/auth", "/oidc", "/webhooks", LivezPath, ReadyzPath}
	spa := web.Wrap(router, router.Pattern, web.Options{Dir: o.WebDistDir, Logger: logger, APIPrefix: "/api",
		Reserved: rootRoutesAnsweredWithProblemNotIndexHTML})
	return middleware.Chain(spa, mws...), nil
}

func rawBodyLimits(uploadMax int64) map[string]int64 {
	if uploadMax <= 0 {
		uploadMax = config.DefaultUploadMaxBytes
	}
	m := map[string]int64{
		importPreviewPattern: kpiimport.MaxFileBytes,
		importCommitPattern:  kpiimport.MaxFileBytes,
	}
	maps.Copy(m, handlers.KnowledgeDocumentRoutes(APIBasePath).BodyLimits)
	uploads, _ := handlers.FileTransferPatterns(APIBasePath)
	for _, pat := range uploads {
		m[pat] = uploadMax
	}
	return m
}

func rawBodyRoutes() map[string]bool {
	m := map[string]bool{importPreviewPattern: true, importCommitPattern: true}
	for _, pat := range handlers.KnowledgeDocumentRoutes(APIBasePath).RawBody {
		m[pat] = true
	}
	uploads, _ := handlers.FileTransferPatterns(APIBasePath)
	for _, pat := range uploads {
		m[pat] = true
	}
	return m
}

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
			case pol.OperationID == "openEventStream":
				p = ratelimit.Stream
			case commentOpsRateLimitedTogether[pol.OperationID]:
				p = ratelimit.Comment
			case uploadOpsRateLimitedTogether[pol.OperationID]:
				p = ratelimit.Upload
			case pol.OperationID == "listMentionCandidates" || pol.OperationID == "search":
				p = ratelimit.Search
			case pol.Action == authz.ActionDashboardOverview || pol.Action == authz.ActionDashboardDivision,
				importOpsRateLimitedAsExpensive[pol.OperationID],
				pol.OperationID == "getGoalTree" && !r.URL.Query().Has("division_id"):
				p = ratelimit.Expensive
			case pol.OperationID == "getEcopaOnboarding" || pol.OperationID == "createEcopaWorkspace":
				p, key = ratelimit.SSO, byIP
			case listOpsRateLimitedAsSearchWhenQueried[pol.OperationID] && r.URL.Query().Has("q"):
				if ratelimit.CheckFirst(w, r, l, ratelimit.Search, ratelimit.Default, key(r), searchedText(pol.OperationID, r)) {
					next.ServeHTTP(w, r)
				}
				return
			}
			if ratelimit.Check(w, r, l, p, key(r)) {
				next.ServeHTTP(w, r)
			}
		})
	}
}

func searchedText(operation string, r *http.Request) string {
	asked := r.URL.Query()
	return strings.Join([]string{operation, r.URL.Path, asked.Get("division_id"),
		strings.ToLower(strings.Join(strings.Fields(asked.Get("q")), " "))}, "\x00")
}

var commentOpsRateLimitedTogether = map[string]bool{"createTaskComment": true, "updateTaskComment": true,
	"createKnowledgeComment": true, "createKnowledgeCommentReply": true, "updateKnowledgeComment": true}

var uploadOpsRateLimitedTogether = map[string]bool{"createTaskAttachment": true, "createKpiCheckinEvidenceFile": true,
	"createKpiEvidenceUpload": true, "addKnowledgeDocumentMedia": true, "importKnowledge": true,
	"putKnowledgeDocument": true}

var listOpsRateLimitedAsSearchWhenQueried = map[string]bool{"listPeople": true, "listUsers": true, "listKnowledge": true,
	"listSharedKnowledge": true, "listTasks": true, "getTaskBoard": true, "listShareTargets": true, "listMyAssignedTasks": true, "getProjectTimeline": true}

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
			case authz.ResDivisionQuery:
				d, ok := queryDivisionID(r)
				if !ok {
					next.ServeHTTP(w, r)
					return
				}
				if !p.CanReadDivision(d) {
					httpx.WriteError(w, r, logger, apperr.ErrNotFound)
					return
				}
				res.DivisionID = d
			}
			if err := authz.Decide(p, pol.Action, res).Err(); err != nil {
				httpx.WriteError(w, r, logger, err)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func guard(logger *slog.Logger) gen.StrictMiddlewareFunc {
	return func(f gen.StrictHandlerFunc, operation string) gen.StrictHandlerFunc {
		id, pol, known := authz.ByStrictName(operation)
		return func(ctx context.Context, w http.ResponseWriter, r *http.Request, request any) (any, error) {
			if !known {
				return nil, fmt.Errorf("authz: operation %s has no policy", operation)
			}
			checkAlsoTrackingWrittenDivisions := &authz.Check{}
			ctx = authz.WithCheck(ctx, checkAlsoTrackingWrittenDivisions)
			if err := installScope(ctx, r, pol.Resource); err != nil {
				return nil, err
			}
			resp, err := f(ctx, w, r, request)
			if err == nil && pol.Resource == authz.ResHandler && !checkAlsoTrackingWrittenDivisions.Done() {
				logger.ErrorContext(ctx, "handler returned without an authorization decision", slog.String("operation", id))
				return nil, fmt.Errorf("authz: %s did not call authz.Require", id)
			}
			if err == nil && pol.Scope == authz.ScopeDivision && !checkAlsoTrackingWrittenDivisions.Scoped() {
				logger.ErrorContext(ctx, "division operation returned without a division scope", slog.String("operation", id))
				return nil, fmt.Errorf("authz: %s did not resolve a division scope", id)
			}
			return resp, err
		}
	}
}

func queryDivisionID(r *http.Request) (uuid.UUID, bool) {
	vs := r.URL.Query()["division_id"]
	if len(vs) != 1 {
		return uuid.Nil(), false
	}
	d, err := uuid.Parse(vs[0])
	if err != nil || d == uuid.Nil() {
		return uuid.Nil(), false
	}
	return d, true
}

func installScope(ctx context.Context, r *http.Request, from authz.ResourceFrom) error {
	var d uuid.UUID
	switch from {
	case authz.ResDivisionPath:
		parsed, err := uuid.Parse(r.PathValue("division_id"))
		if err != nil {
			return apperr.ErrNotFound
		}
		d = parsed
	case authz.ResDivisionQuery:
		parsed, ok := queryDivisionID(r)
		if !ok {
			return apperr.ErrNotFound
		}
		d = parsed
	default:
		return nil
	}
	_, err := authz.DivisionScope(ctx, d)
	return err
}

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

func newRouter(o Options, logger *slog.Logger) *httpx.Router {
	router := httpx.NewRouter()
	router.Handle("GET "+LivezPath, health.Livez())
	router.Handle("GET "+ReadyzPath, health.Readyz(o.DB, o.Readiness, logger))
	registerEcopaRoot(router, o)

	if o.API != nil {
		apicodec.Install()
		var strictMiddlewaresOutermostLast []gen.StrictMiddlewareFunc
		strictMiddlewaresOutermostLast = append(strictMiddlewaresOutermostLast, guard(logger))
		if o.Idempotency != nil {
			strictMiddlewaresOutermostLast = append(strictMiddlewaresOutermostLast, o.Idempotency.Middleware())
		}
		strictMiddlewaresOutermostLast = append(strictMiddlewaresOutermostLast, handlers.ImportPreparse)
		strictMiddlewaresOutermostLast = append(strictMiddlewaresOutermostLast, handlers.WithRequest)
		strict := gen.NewStrictHandlerWithOptions(o.API, strictMiddlewaresOutermostLast, gen.StrictHTTPServerOptions{
			RequestErrorHandlerFunc:  apicodec.RequestBodyErrorHandler(logger),
			ResponseErrorHandlerFunc: responseError(logger),
		})
		writer, _ := o.API.(handlers.ContentWriter)
		routeMiddlewaresInnermostFirst := []gen.MiddlewareFunc{
			handlers.RequiredMembers(APIBasePath, logger),
			precheck(authz.NewPolicyIndex(APIBasePath), logger),
			handlers.ContentSaveBudget(APIBasePath, writer, logger),
			handlers.OperationBodyLimits(APIBasePath, o.UploadMaxBytes),
			handlers.DocumentDeadlines(APIBasePath),
			handlers.FileDeadlines(APIBasePath),
		}
		gen.HandlerWithOptions(strict, gen.StdHTTPServerOptions{
			BaseURL:          APIBasePath,
			BaseRouter:       router,
			Middlewares:      routeMiddlewaresInnermostFirst,
			ErrorHandlerFunc: apicodec.ParamErrorHandler(logger),
		})
		var stream http.Handler = http.HandlerFunc(notFound)
		if o.Stream != nil {
			stream = o.Stream
		}
		router.Handle(StreamPattern, stream)
	}
	return router
}

func registerEcopaRoot(router *httpx.Router, o Options) {
	var h EcopaRoutes = notConfiguredEcopa{}
	if o.EcopaRoot != nil {
		h = o.EcopaRoot
	}
	ips := o.ClientIP
	if ips == nil {
		ips = clientip.New(nil)
	}
	wrap := func(p ratelimit.Policy, maxBody int64, limitAs503SoEcopaRetriesInsteadOfDropping bool, f http.HandlerFunc) http.Handler {
		byIP := ratelimit.ByIP(ips)
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if o.Limiter != nil {
				if limitAs503SoEcopaRetriesInsteadOfDropping {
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
	router.Handle("GET "+EcopaRedirectPath, wrap(ratelimit.SSORedirect, 0, false, h.EcopaLoginRedirect))
	router.Handle("GET "+EcopaCallbackPath, wrap(ratelimit.SSOCallback, 0, false, limitFailedLogins(o.Limiter, ips, h.EcopaLoginCallback)))
	router.Handle("POST "+EcopaWebhookPath, wrap(ratelimit.Webhook, ecopaWebhookMaxBody, true, h.EcopaWebhook))
	router.Handle("POST "+OIDCBackchannelPath, wrap(ratelimit.OIDCLogout, oidcBackchannelMaxBody, true, h.OIDCBackchannelLogout))
}

func limitFailedLogins(l *ratelimit.Limiter, ips *clientip.Resolver, callback http.HandlerFunc) http.HandlerFunc {
	if l == nil {
		return callback
	}
	byIP := ratelimit.ByIP(ips)
	return func(w http.ResponseWriter, r *http.Request) {
		if ratelimit.Blocked(w, r, l, ratelimit.SSOFailure, byIP(r)) {
			return
		}
		callback(w, r)
		if strings.HasPrefix(w.Header().Get("Location"), handlers.LoginErrorLocation) {
			l.Allow(ratelimit.SSOFailure, byIP(r))
		}
	}
}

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
