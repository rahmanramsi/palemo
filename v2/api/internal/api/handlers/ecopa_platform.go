package handlers

import (
	"context"
	"strconv"

	"github.com/jackc/pgx/v5"
	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	ecopaconfig "github.com/palemo/palemo/v2/api/internal/ecopa/config"
	"github.com/palemo/palemo/v2/api/internal/ecopa/platformadmin"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

// EcopaPlatformHandlers implements /api/v1/platform/ecopa/* (ECOPA.md §11,
// §12). Owner: ecopa-platform (wave 5).
//
// platform_admin is enforced before the handler (authz ActionPlatform*,
// 403 platform_admin_required; Principal.PlatformAdmin is read from users
// on every request) and re-checked by the platformadmin service. Instance
// tables have no tenant: the tenant transaction (InTx) only carries the
// session; it grants nothing beyond the caller's own tenant.
type EcopaPlatformHandlers struct{ *Deps }

func (h *EcopaPlatformHandlers) platformSvc() *platformadmin.Service {
	s := &platformadmin.Service{DB: h.Pool}
	if h.Ecopa != nil {
		s.Store, s.Jobs = h.Ecopa.Config, h.Ecopa.Jobs
	}
	return s
}

// GetEcopaIntegration returns the non-secret settings and has_* flags.
func (h *EcopaPlatformHandlers) GetEcopaIntegration(ctx context.Context, _ gen.GetEcopaIntegrationRequestObject) (gen.GetEcopaIntegrationResponseObject, error) {
	var v ecopaconfig.Values
	err := h.InTx(ctx, func(tx pgx.Tx) error {
		var err error
		v, err = h.platformSvc().Integration(ctx, tx)
		return err
	})
	if err != nil {
		return nil, err
	}
	opt := func(s string) nullable.Nullable[string] {
		if s == "" {
			return nullable.NewNullNullable[string]()
		}
		return nullable.NewNullableWithValue(s)
	}
	status := gen.EcopaIntegrationIntegrationStatus(ecopaconfig.StatusOff)
	if v.On() {
		status = gen.EcopaIntegrationIntegrationStatus(ecopaconfig.StatusOn)
	}
	reg := gen.EcopaRegistrationStatus("none")
	switch v.RegistrationStatus {
	case ecopaconfig.RegistrationPending, ecopaconfig.RegistrationActive, ecopaconfig.RegistrationRejected:
		reg = gen.EcopaRegistrationStatus(v.RegistrationStatus)
	}
	return gen.GetEcopaIntegration200JSONResponse{Body: gen.EcopaIntegration{
		IntegrationStatus:                 status,
		RegistrationStatus:                reg,
		RegistrationMessage:               opt(v.RegistrationMessage),
		RegistrationMessageCode:           nullableEnum[gen.EcopaRegistrationMessageCode](v.RegistrationMessageCode),
		AppName:                           opt(v.AppName),
		AppSlug:                           opt(v.AppSlug),
		BaseUrl:                           opt(v.BaseURL),
		EcopaUrl:                          opt(v.EcopaURL),
		WebhookUrl:                        opt(v.WebhookURL),
		RedirectUri:                       opt(v.RedirectURI),
		HasKeyIntegration:                 v.Has[ecopaconfig.KeyIntegration],
		HasRegistrationVerificationSecret: v.Has[ecopaconfig.KeyRegistrationVerification],
		HasClientId:                       v.Has[ecopaconfig.KeyClientID],
		HasClientSecret:                   v.Has[ecopaconfig.KeyClientSecret],
		HasApiToken:                       v.Has[ecopaconfig.KeyAPIToken],
		ReconcileAvailable:                v.ReconcileReady(),
	}, Headers: gen.GetEcopaIntegration200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// PutEcopaApiToken stores the write-only API token encrypted (audited
// without the value).
func (h *EcopaPlatformHandlers) PutEcopaApiToken(ctx context.Context, req gen.PutEcopaApiTokenRequestObject) (gen.PutEcopaApiTokenResponseObject, error) { //nolint:staticcheck // name fixed by gen.StrictServerInterface (operationId)
	var tok *string
	if req.Body != nil {
		tok = req.Body.ApiToken
	}
	if err := platformadmin.ValidateToken(tok); err != nil {
		return nil, err
	}
	if err := h.InTx(ctx, func(tx pgx.Tx) error { return h.platformSvc().SetAPIToken(ctx, tx, tok) }); err != nil {
		return nil, err
	}
	return gen.PutEcopaApiToken204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// DeleteEcopaApiToken removes the API token (idempotent).
func (h *EcopaPlatformHandlers) DeleteEcopaApiToken(ctx context.Context, _ gen.DeleteEcopaApiTokenRequestObject) (gen.DeleteEcopaApiTokenResponseObject, error) { //nolint:staticcheck // name fixed by gen.StrictServerInterface (operationId)
	if err := h.InTx(ctx, func(tx pgx.Tx) error { return h.platformSvc().DeleteAPIToken(ctx, tx) }); err != nil {
		return nil, err
	}
	return gen.DeleteEcopaApiToken204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// RunEcopaReconcile enqueues a manual reconciliation run (Idempotency-Key:
// the job insert, its audit event and the stored response commit together).
func (h *EcopaPlatformHandlers) RunEcopaReconcile(ctx context.Context, _ gen.RunEcopaReconcileRequestObject) (gen.RunEcopaReconcileResponseObject, error) {
	var id int64
	err := h.InTx(ctx, func(tx pgx.Tx) error {
		var err error
		id, err = h.platformSvc().StartReconcile(ctx, tx)
		return err
	})
	if err != nil {
		return nil, err
	}
	return gen.RunEcopaReconcile202JSONResponse{Body: gen.EcopaReconcileAccepted{JobId: strconv.FormatInt(id, 10)},
		Headers: gen.RunEcopaReconcile202ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// ListEcopaReconcileRuns lists reconcile runs (River jobs), newest first.
func (h *EcopaPlatformHandlers) ListEcopaReconcileRuns(ctx context.Context, req gen.ListEcopaReconcileRunsRequestObject) (gen.ListEcopaReconcileRunsResponseObject, error) {
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	page, err := h.platformSvc().ListRuns(ctx, lq.Cursor, lq.Limit)
	if err != nil {
		return nil, err
	}
	next, prev := pageCursors(page)
	return gen.ListEcopaReconcileRuns200JSONResponse{Body: gen.EcopaReconcileRunList{Items: mapItems(page.Items, reconcileRunOut),
		NextCursor: next, PrevCursor: prev},
		Headers: gen.ListEcopaReconcileRuns200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func reconcileRunOut(r platformadmin.Run) gen.EcopaReconcileRun {
	count := func(f func() int) nullable.Nullable[int32] {
		if r.Output == nil {
			return nullable.NewNullNullable[int32]()
		}
		return nullable.NewNullableWithValue(int32(f())) //nolint:gosec // counts are bounded by the user table
	}
	return gen.EcopaReconcileRun{
		Id:          strconv.FormatInt(r.ID, 10),
		State:       gen.EcopaReconcileRunState(r.State),
		Trigger:     gen.EcopaReconcileRunTrigger(r.Trigger),
		CreatedAt:   r.CreatedAt,
		AttemptedAt: nullableTimeOut(r.AttemptedAt),
		FinishedAt:  nullableTimeOut(r.FinishedAt),
		Attempt:     r.Attempt,
		Checked:     count(func() int { return r.Output.Checked }),
		Revoked:     count(func() int { return r.Output.Revoked }),
		Restored:    count(func() int { return r.Output.Restored }),
		Error:       nullableStr(r.Error),
		ErrorCode:   nullableEnum[gen.EcopaReconcileErrorCode](r.ErrorCode),
		SkipReason:  nullableEnum[gen.EcopaReconcileSkipReason](r.SkipReason),
	}
}

// nullableEnum maps "" to JSON null and any other value to the enum type.
func nullableEnum[T ~string](s string) nullable.Nullable[T] {
	if s == "" {
		return nullable.NewNullNullable[T]()
	}
	return nullable.NewNullableWithValue(T(s))
}
