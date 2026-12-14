package handlers

import (
	"net/http"

	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

// EcopaRootHandlers serves the Ecopa routes at the root origin, outside
// /api/v1 and outside the generated strict server (openapi.yaml path-level
// servers "/", excluded in oapi-codegen.yaml):
//
//	GET  /auth/ecopa/redirect     EcopaLoginRedirect     ecopa_sso_root.go    (ecopa-sso)
//	GET  /auth/ecopa/callback     EcopaLoginCallback     ecopa_sso_root.go    (ecopa-sso)
//	POST /webhooks/ecopa          EcopaWebhook           ecopa_events_root.go (ecopa-events)
//	POST /oidc/backchannel-logout OIDCBackchannelLogout  ecopa_events_root.go (ecopa-events)
//
// internal/server registers them before the SPA fallback with request id,
// access log, recover, security headers and Cache-Control: no-store; per-IP
// rate limits (classes sso / webhook / oidc_logout); body caps 1 MiB
// (webhook) and 16 KiB (back-channel logout, applied by the server with
// http.MaxBytesReader). Webhook and back-channel logout bypass
// CrossOriginProtection and never resolve a session. This file is owned by
// the foundation: agents only add method bodies in their own files.
type EcopaRootHandlers struct{ *Deps }

// NewEcopaRoot returns the root-route handlers.
func NewEcopaRoot(d *Deps) *EcopaRootHandlers { return &EcopaRootHandlers{Deps: d} }

// writeRootProblem writes an RFC 9457 problem for root routes (redirect /
// callback infrastructure errors). Webhook and back-channel logout use their
// own JSON bodies (EcopaWebhookResult, OidcLogoutError) for 4xx.
func writeRootProblem(w http.ResponseWriter, r *http.Request, status int, code, detail string) {
	httpx.WriteProblem(w, r, httpx.NewProblem(status, code, detail))
}
