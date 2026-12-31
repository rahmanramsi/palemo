package handlers

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/ecopa/oidcrp"
	"github.com/palemo/palemo/api/internal/ecopa/onboarding"
	"github.com/palemo/palemo/api/internal/platform/cookies"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/httpx"
)

const LoginErrorLocation = "/login?error="

const (
	OIDCBindingCookie = cookies.OIDCBindingName
	loginStateTTL     = 10 * time.Minute
	maxReturnTo       = 512
	onboardingPath    = "/onboarding/workspace"

	loginErrDisabled     = "ecopa_disabled"
	loginErrStateInvalid = "ecopa_state_invalid"
	loginErrDenied       = "ecopa_denied"
	loginErrTokenInvalid = "ecopa_token_invalid" //nolint:gosec
)

func SanitizeReturnTo(s string) string {
	if s == "" || len(s) > maxReturnTo || s[0] != '/' || strings.HasPrefix(s, "//") ||
		strings.ContainsAny(s, "\\") || strings.ContainsFunc(s, func(r rune) bool { return r < 0x20 || r == 0x7f }) {
		return "/"
	}
	u, err := url.Parse(s)
	if err != nil || u.Scheme != "" || u.Host != "" || u.User != nil || u.Opaque != "" {
		return "/"
	}
	return s
}

func randomToken() (string, []byte, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", nil, err
	}
	tok := base64.RawURLEncoding.EncodeToString(b)
	return tok, sha256Of(tok), nil
}

func sha256Of(s string) []byte {
	h := sha256.Sum256([]byte(s))
	return h[:]
}

func (h *EcopaRootHandlers) bindingCookie(v string, maxAge int) string {
	return h.Sessions.Cookies().Set(cookies.OIDCBinding, v, maxAge)
}

func redirect(w http.ResponseWriter, location string) {
	w.Header().Set("Location", location)
	w.WriteHeader(http.StatusFound)
}

func redirectLoginError(w http.ResponseWriter, code string) {
	redirect(w, LoginErrorLocation+url.QueryEscape(code))
}

func (h *EcopaRootHandlers) rp() *oidcrp.RP {
	if h.Ecopa == nil {
		return nil
	}
	return h.Ecopa.RP
}

func (h *EcopaRootHandlers) internalError(w http.ResponseWriter, r *http.Request, msg string, err error) {
	if p := httpx.ProblemFor(err); p.Status == http.StatusServiceUnavailable {
		h.Logger.WarnContext(r.Context(), msg, slog.String("error", err.Error()))
		httpx.WriteProblem(w, r, p)
		return
	}
	h.Logger.ErrorContext(r.Context(), msg, slog.String("error", err.Error()))
	writeRootProblem(w, r, http.StatusInternalServerError, httpx.CodeInternal, "An unexpected error occurred.")
}

func (h *EcopaRootHandlers) EcopaLoginRedirect(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	rp := h.rp()
	if rp == nil {
		redirectLoginError(w, loginErrDisabled)
		return
	}
	on, err := rp.Enabled(ctx)
	if err != nil {
		h.internalError(w, r, "ecopa sso: load integration", err)
		return
	}
	if !on {
		redirectLoginError(w, loginErrDisabled)
		return
	}
	returnTo := SanitizeReturnTo(r.URL.Query().Get("return_to"))
	state, stateHash, err := randomToken()
	if err != nil {
		h.internalError(w, r, "ecopa sso: random", err)
		return
	}
	binding, bindingHash, err := randomToken()
	if err != nil {
		h.internalError(w, r, "ecopa sso: random", err)
		return
	}
	ar, err := rp.AuthCodeURL(ctx, state)
	switch {
	case errors.Is(err, oidcrp.ErrDisabled), errors.Is(err, oidcrp.ErrKeySetUnavailable):
		redirectLoginError(w, loginErrDisabled)
		return
	case err != nil:
		h.internalError(w, r, "ecopa sso: authorization request", err)
		return
	}
	err = q.New(h.Pool).GlobalInsertOIDCLoginState(ctx, q.GlobalInsertOIDCLoginStateParams{
		StateHash: stateHash, BindingHash: bindingHash, ReturnTo: returnTo,
		CodeVerifier: pgtype.Text{String: ar.CodeVerifier, Valid: ar.CodeVerifier != ""},
		ExpiresAt:    pgtype.Timestamptz{Time: h.NowTime().Add(loginStateTTL), Valid: true},
	})
	if err != nil {
		h.internalError(w, r, "ecopa sso: store login state", err)
		return
	}
	w.Header().Add("Set-Cookie", h.bindingCookie(binding, int(loginStateTTL.Seconds())))
	redirect(w, ar.URL)
}

func (h *EcopaRootHandlers) EcopaLoginCallback(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	w.Header().Add("Set-Cookie", h.bindingCookie("", -1))
	qs := r.URL.Query()
	if qs.Has("error") {
		redirectLoginError(w, loginErrDenied)
		return
	}
	rp := h.rp()
	if rp == nil {
		redirectLoginError(w, loginErrDisabled)
		return
	}
	state, code := qs.Get("state"), qs.Get("code")
	binding, hasBinding := h.Sessions.Cookies().Read(r, cookies.OIDCBinding)
	if state == "" || len(state) > 128 || !hasBinding || len(binding) != 43 {
		redirectLoginError(w, loginErrStateInvalid)
		return
	}
	st, err := q.New(h.Pool).GlobalConsumeOIDCLoginState(ctx, q.GlobalConsumeOIDCLoginStateParams{
		StateHash: sha256Of(state), BindingHash: sha256Of(binding)})
	if errors.Is(err, pgx.ErrNoRows) {
		redirectLoginError(w, loginErrStateInvalid)
		return
	}
	if err != nil {
		h.internalError(w, r, "ecopa sso: consume login state", err)
		return
	}
	if code == "" || len(code) > 4096 {
		redirectLoginError(w, loginErrTokenInvalid)
		return
	}
	claims, err := rp.Exchange(ctx, code, st.CodeVerifier.String)
	switch {
	case errors.Is(err, oidcrp.ErrDisabled):
		redirectLoginError(w, loginErrDisabled)
		return
	case err != nil:
		redirectLoginError(w, loginErrTokenInvalid)
		return
	}
	svc := &onboarding.Service{Pool: h.Pool, Sessions: h.Sessions, Now: h.Now}
	res, err := svc.Login(ctx, r, claims)
	if err != nil {
		h.internalError(w, r, "ecopa sso: onboarding", err)
		return
	}
	switch res.Kind {
	case onboarding.KindSession:
		w.Header().Add("Set-Cookie", res.SetCookie)
		redirect(w, SanitizeReturnTo(st.ReturnTo))
	case onboarding.KindWizard:
		w.Header().Add("Set-Cookie", res.SetCookie)
		redirect(w, onboardingPath)
	default:
		redirectLoginError(w, res.LoginError)
	}
}
