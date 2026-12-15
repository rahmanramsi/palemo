package handlers

import (
	"context"
	"errors"
	"net/http"

	"github.com/jackc/pgx/v5"
	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/auth"
	"github.com/palemo/palemo/v2/api/internal/ecopa/onboarding"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/config"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

type EcopaAuthHandlers struct{ *Deps }

func (h *EcopaAuthHandlers) onboarding() *onboarding.Service {
	return &onboarding.Service{Pool: h.Pool, Sessions: h.Sessions, Now: h.Now}
}

func (h *EcopaAuthHandlers) GetAuthConfig(ctx context.Context, _ gen.GetAuthConfigRequestObject) (gen.GetAuthConfigResponseObject, error) {
	out := gen.AuthConfig{
		DevLoginEnabled: auth.DevLoginCompiled && h.Config != nil && h.Config.Env == config.EnvDevelopment,
		EcopaLoginUrl:   gen.Authecoparedirect,
		EcopaLogoutUrl:  nullable.NewNullNullable[string](),
	}
	if h.Ecopa != nil && h.Ecopa.RP != nil {
		on, err := h.Ecopa.RP.Enabled(ctx)
		if err != nil {
			return nil, err
		}
		out.EcopaEnabled = on
		if on {
			if d, err := h.Ecopa.RP.Discovery(ctx); err == nil && d.EndSessionEndpoint != "" {
				out.EcopaLogoutUrl = nullable.NewNullableWithValue(d.EndSessionEndpoint)
			}
		}
	}
	return gen.GetAuthConfig200JSONResponse{Body: out, Headers: gen.GetAuthConfig200ResponseHeaders{
		XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *EcopaAuthHandlers) onboardingToken(ctx context.Context) string {
	r, _ := RequestFrom(ctx)
	return h.onboarding().TokenFrom(r)
}

func (h *EcopaAuthHandlers) GetEcopaOnboarding(ctx context.Context, _ gen.GetEcopaOnboardingRequestObject) (gen.GetEcopaOnboardingResponseObject, error) {
	p, err := h.onboarding().Get(ctx, h.onboardingToken(ctx))
	if err != nil {
		return nil, err
	}
	return gen.GetEcopaOnboarding200JSONResponse{
		Body:    gen.EcopaOnboarding{OrganizationName: p.OrganizationName, CanCreateWorkspace: p.CanCreateWorkspace},
		Headers: gen.GetEcopaOnboarding200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)},
	}, nil
}

func (h *EcopaAuthHandlers) CreateEcopaWorkspace(ctx context.Context, req gen.CreateEcopaWorkspaceRequestObject) (gen.CreateEcopaWorkspaceResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	v := &apperr.ValidationError{}
	name := requiredName(v, "name", req.Body.Name, maxNameLen)
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	token := h.onboardingToken(ctx)
	r, _ := RequestFrom(ctx)
	created, err := h.onboarding().CreateWorkspace(ctx, r, token, string(req.Params.IdempotencyKey), name)
	if err != nil {
		return nil, err
	}
	id, err := h.Sessions.LoadIdentity(ctx, created.TenantID, created.UserID, auth.ProviderEcopa)
	if err != nil {
		return nil, err
	}
	ctx = auth.WithIdentity(ctx, id)
	var me gen.Me
	if err := db.InTenantTx(ctx, h.Pool, created.TenantID, func(tx pgx.Tx) (err error) {
		me, err = h.Me(ctx, tx, id)
		return err
	}); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, apperr.ErrUnauthenticated
		}
		return nil, err
	}
	cookie := created.SetCookie
	return EcopaWorkspaceCreated{CreateEcopaWorkspace201JSONResponse: gen.CreateEcopaWorkspace201JSONResponse{Body: me, Headers: gen.CreateEcopaWorkspace201ResponseHeaders{
		Location: apiBase + "/me", SetCookie: &cookie, XRequestId: reqctx.RequestID(ctx)}},
		ClearOnboarding: h.onboarding().ClearCookie()}, nil
}

type EcopaWorkspaceCreated struct {
	gen.CreateEcopaWorkspace201JSONResponse
	ClearOnboarding string
}

func (r EcopaWorkspaceCreated) VisitCreateEcopaWorkspaceResponse(w http.ResponseWriter) error {
	return r.CreateEcopaWorkspace201JSONResponse.VisitCreateEcopaWorkspaceResponse(clearOnboardingWriter{w, r.ClearOnboarding})
}

type clearOnboardingWriter struct {
	http.ResponseWriter
	clear string
}

func (c clearOnboardingWriter) WriteHeader(code int) {
	c.Header().Add("Set-Cookie", c.clear)
	c.ResponseWriter.WriteHeader(code)
}
