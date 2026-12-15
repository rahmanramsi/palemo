package handlers

import (
	"errors"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"time"

	"github.com/palemo/palemo/v2/api/internal/ecopa/logout"
	"github.com/palemo/palemo/v2/api/internal/ecopa/webhook"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

const retryAfterEcopa = 30

func (h *EcopaRootHandlers) logger() *slog.Logger {
	if h.Logger != nil {
		return h.Logger
	}
	return slog.Default()
}

func writeUnavailable(w http.ResponseWriter, r *http.Request) {
	p := httpx.NewProblem(http.StatusServiceUnavailable, httpx.CodeUnavailable, "The service is temporarily unavailable. Retry later.")
	p.RetryAfter = retryAfterEcopa
	httpx.WriteProblem(w, r, p)
}

func writeTooLarge(w http.ResponseWriter, r *http.Request) {
	httpx.WriteProblem(w, r, httpx.NewProblem(http.StatusRequestEntityTooLarge, httpx.CodePayloadTooLarge, "Request body is too large."))
}

func (h *EcopaRootHandlers) EcopaWebhook(w http.ResponseWriter, r *http.Request) {
	start := time.Now()
	req := webhook.Request{
		Event:     r.Header.Get("X-Ecopa-Event"),
		Delivery:  r.Header.Get("X-Ecopa-Delivery"),
		Signature: r.Header.Get("X-Ecopa-Signature"),
	}
	var resp webhook.Response
	status := 0
	defer func() { //nolint:contextcheck
		h.logger().LogAttrs(r.Context(), slog.LevelInfo, "ecopa webhook",
			webhook.LogAttrs(req, resp.Body.EventID, resp, status, time.Since(start))...)
	}()
	body, err := io.ReadAll(r.Body)
	if err != nil {
		if _, ok := errors.AsType[*http.MaxBytesError](err); ok {
			status = http.StatusRequestEntityTooLarge
			writeTooLarge(w, r)
			return
		}
		status = http.StatusBadRequest
		httpx.WriteJSON(w, r, status, webhook.Body{Status: webhook.StatusRejected, Code: webhook.CodeInvalidRequest})
		return
	}
	req.Body = body
	if h.Ecopa == nil || h.Ecopa.Config == nil || h.Pool == nil {
		status = http.StatusServiceUnavailable
		writeUnavailable(w, r)
		return
	}
	svc := &webhook.Service{DB: h.Pool, Config: h.Ecopa.Config, Now: h.Now}
	resp, err = svc.Handle(r.Context(), req)
	if err != nil {
		status = http.StatusServiceUnavailable
		writeUnavailable(w, r)
		return
	}
	status = resp.HTTPStatus
	httpx.WriteJSON(w, r, status, resp.Body)
}

type oidcLogoutError struct {
	Error string `json:"error"`
}

type oidcLogoutResult struct {
	Status string `json:"status"`
}

func (h *EcopaRootHandlers) OIDCBackchannelLogout(w http.ResponseWriter, r *http.Request) {
	start := time.Now()
	status, replay, revoked := 0, false, int64(0)
	defer func() { //nolint:contextcheck
		h.logger().LogAttrs(r.Context(), slog.LevelInfo, "oidc backchannel logout",
			slog.Int("status", status), slog.Bool("replay", replay), slog.Int64("revoked_sessions", revoked),
			slog.Duration("duration", time.Since(start)))
	}()
	badRequest := func() {
		status = http.StatusBadRequest
		httpx.WriteJSON(w, r, status, oidcLogoutError{Error: logout.ErrInvalidRequest})
	}
	if mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || mt != "application/x-www-form-urlencoded" {
		badRequest()
		return
	}
	if err := r.ParseForm(); err != nil {
		if _, ok := errors.AsType[*http.MaxBytesError](err); ok {
			status = http.StatusRequestEntityTooLarge
			writeTooLarge(w, r)
			return
		}
		badRequest()
		return
	}
	tokens := r.PostForm["logout_token"]
	if len(tokens) != 1 || tokens[0] == "" {
		badRequest()
		return
	}
	if h.Ecopa == nil || h.Ecopa.RP == nil || h.Pool == nil {
		status = http.StatusServiceUnavailable
		writeUnavailable(w, r)
		return
	}
	svc := &logout.Service{DB: h.Pool, Verifier: h.Ecopa.RP, Now: h.Now}
	res, err := svc.Logout(r.Context(), tokens[0])
	if err != nil {
		status = http.StatusServiceUnavailable
		writeUnavailable(w, r)
		return
	}
	status, replay, revoked = res.HTTPStatus, res.Replay, res.Revoked
	if res.HTTPStatus != http.StatusOK {
		httpx.WriteJSON(w, r, status, oidcLogoutError{Error: res.Error})
		return
	}
	httpx.WriteJSON(w, r, status, oidcLogoutResult{Status: res.Status})
}
