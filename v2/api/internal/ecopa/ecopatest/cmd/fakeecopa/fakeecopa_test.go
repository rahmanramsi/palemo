package fakeecopa

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"os/signal"
	"strings"
	"sync"
	"syscall"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	ecopaconfig "github.com/palemo/palemo/v2/api/internal/ecopa/config"
	"github.com/palemo/palemo/v2/api/internal/ecopa/ecopatest"
	"github.com/palemo/palemo/v2/api/internal/platform/secretbox"
)

type identityIn struct {
	Sub           string                  `json:"sub"`
	Organization  *ecopatest.Organization `json:"organization"`
	Email         string                  `json:"email"`
	Name          string                  `json:"name"`
	PlatformAdmin bool                    `json:"platform_admin"`
	AppRole       string                  `json:"app_role"`
}

func (in identityIn) identity() ecopatest.Identity {
	return ecopatest.Identity{Sub: in.Sub, Organization: in.Organization, Email: in.Email, Name: in.Name,
		PlatformAdmin: in.PlatformAdmin, AppRole: in.AppRole}
}

type decisionIn struct {
	Approve bool         `json:"approve"`
	Reason  string       `json:"reason"`
	Owners  []identityIn `json:"owners"`
}

type eventIn struct {
	Event          string     `json:"event"`
	User           identityIn `json:"user"`
	AgeSeconds     int        `json:"age_seconds"`
	WrongSignature bool       `json:"wrong_signature"`
	Times          int        `json:"times"`
}

type deliveryOut struct {
	Event    string `json:"event"`
	EventID  string `json:"event_id"`
	Status   int    `json:"status"`
	Response string `json:"response"`
}

func deliveryResult(d *ecopatest.Delivery) deliveryOut {
	return deliveryOut{Event: d.Event, EventID: d.DeliveryID, Status: d.Status, Response: string(d.Response)}
}

func decodeInto(w http.ResponseWriter, r *http.Request, v any) bool {
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(v); err != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return false
	}
	return true
}

func answer(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}

func randHex(t *testing.T, n int) string {
	t.Helper()
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		t.Fatal(err)
	}
	return hex.EncodeToString(b)
}

func TestServe(t *testing.T) {
	stateFile := os.Getenv("FAKEECOPA_STATE_FILE")
	if stateFile == "" {
		t.Skip("manual fake Ecopa process: set FAKEECOPA_STATE_FILE")
	}
	redirect := os.Getenv("FAKEECOPA_REDIRECT_URI")
	if redirect == "" {
		t.Fatal("FAKEECOPA_REDIRECT_URI is required")
	}
	clientID := "palemo-smoke-" + randHex(t, 4)
	webhookSecret := randHex(t, 32)
	registrationCode := strings.ToUpper(randHex(t, 16))
	origin := ecopatest.Origin(redirect)
	sender := ecopatest.NewWebhookSender(origin + "/webhooks/ecopa")
	var secretMu sync.Mutex
	apiToken := "fake-api-" + randHex(t, 16)
	fake := ecopatest.New(t, ecopatest.Options{ClientID: clientID, RedirectURI: redirect, APIToken: apiToken,
		RegistrationCode: registrationCode})

	if os.Getenv("FAKEECOPA_SEED_WEBHOOK_SECRET") == "1" {
		seedWebhookSecret(t, webhookSecret)
	}

	mux := http.NewServeMux()
	mux.HandleFunc("POST /identity", func(w http.ResponseWriter, r *http.Request) {
		var in identityIn
		if !decodeInto(w, r, &in) {
			return
		}
		fake.SetIdentity(in.identity())
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("POST /accesses", func(w http.ResponseWriter, r *http.Request) {
		var in []identityIn
		if !decodeInto(w, r, &in) {
			return
		}
		list := make([]ecopatest.Access, 0, len(in))
		for _, a := range in {
			list = append(list, ecopatest.Access{GrantedAt: time.Now().Add(-time.Hour), User: a.identity()})
		}
		fake.SetAccesses(list)
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("GET /logout-token", func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(fake.LogoutToken(r.URL.Query().Get("sub"))))
	})
	mux.HandleFunc("GET /last-authorize", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(fake.LastAuthorize())
	})
	mux.HandleFunc("POST /advertise-pkce", func(w http.ResponseWriter, r *http.Request) {
		fake.SetAdvertisePKCE(r.URL.Query().Get("on") == "true")
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("POST /registration-mode", func(w http.ResponseWriter, r *http.Request) {
		modes := map[string]ecopatest.RegistrationMode{"accepted": ecopatest.RegAccepted, "conflict": ecopatest.RegConflict,
			"unavailable": ecopatest.RegUnavailable, "response-lost": ecopatest.RegResponseLost}
		mode, ok := modes[r.URL.Query().Get("mode")]
		if !ok {
			http.Error(w, "unknown mode", http.StatusBadRequest)
			return
		}
		fake.SetRegistrationMode(mode)
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("POST /authorize-denied", func(w http.ResponseWriter, r *http.Request) {
		fake.SetAuthorizeDenied(r.URL.Query().Get("on") == "true")
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("POST /registration-decision", func(w http.ResponseWriter, r *http.Request) {
		var in decisionIn
		if !decodeInto(w, r, &in) {
			return
		}
		var d ecopatest.Decision
		ok := false
		for _, req := range fake.RegistrationRequests() {
			if in.Approve && !ok {
				d, ok = fake.ApproveRegistration(req.ID)
			} else if !ok {
				d, ok = fake.RejectRegistration(req.ID, in.Reason)
			}
		}
		if !ok {
			http.Error(w, "no pending registration request", http.StatusConflict)
			return
		}
		sent, err := sender.Send(r.Context(), d.SigningSecret, d.Event)
		if err != nil {
			http.Error(w, "webhook target unreachable", http.StatusBadGateway)
			return
		}
		out := []deliveryOut{deliveryResult(sent)}
		if in.Approve {
			secretMu.Lock()
			webhookSecret = d.WebhookSecret
			secretMu.Unlock()
			owners := make([]ecopatest.Identity, 0, len(in.Owners))
			for _, o := range in.Owners {
				owners = append(owners, o.identity())
			}
			for _, e := range fake.AfterApproval(owners...) {
				sent, err := sender.Send(r.Context(), d.WebhookSecret, e)
				if err != nil {
					http.Error(w, "webhook target unreachable", http.StatusBadGateway)
					return
				}
				out = append(out, deliveryResult(sent))
			}
		}
		answer(w, out)
	})
	mux.HandleFunc("POST /event", func(w http.ResponseWriter, r *http.Request) {
		var in eventIn
		if !decodeInto(w, r, &in) {
			return
		}
		makers := map[string]func(ecopatest.Identity) ecopatest.Event{
			"app.access.granted": fake.AccessGranted, "app.access.restored": fake.AccessRestored,
			"app.access.revoked": func(id ecopatest.Identity) ecopatest.Event { return fake.AccessRevoked(id, false) },
			"user.updated":       fake.UserUpdated, "user.enabled": fake.UserEnabled,
			"user.disabled": fake.UserDisabled, "user.deleted": fake.UserDeleted,
			"app.admin_bootstrap": func(id ecopatest.Identity) ecopatest.Event { return fake.AdminBootstrap(id) },
		}
		maker, ok := makers[in.Event]
		if !ok {
			http.Error(w, "unknown event", http.StatusBadRequest)
			return
		}
		e := maker(in.User.identity())
		if in.AgeSeconds != 0 {
			e = ecopatest.Stale(e, time.Duration(in.AgeSeconds)*time.Second)
		}
		secretMu.Lock()
		secret := webhookSecret
		secretMu.Unlock()
		if in.WrongSignature {
			secret = "wrong-" + secret
		}
		out := []deliveryOut{}
		for range max(in.Times, 1) {
			sent, err := sender.Send(r.Context(), secret, e)
			if err != nil {
				http.Error(w, "webhook target unreachable", http.StatusBadGateway)
				return
			}
			out = append(out, deliveryResult(sent))
		}
		answer(w, out)
	})
	mux.HandleFunc("POST /logout", func(w http.ResponseWriter, r *http.Request) {
		status, body, err := ecopatest.SendLogout(r.Context(), origin+"/oidc/backchannel-logout", fake.LogoutToken(r.URL.Query().Get("sub")))
		if err != nil {
			http.Error(w, "logout target unreachable", http.StatusBadGateway)
			return
		}
		answer(w, deliveryOut{Event: "backchannel-logout", Status: status, Response: string(body)})
	})
	ctl := httptest.NewServer(mux)
	defer ctl.Close()

	state, err := json.Marshal(map[string]string{
		"ecopa_url": fake.EcopaURL(), "control_url": ctl.URL, "client_id": clientID,
		"client_secret": fake.Options().ClientSecret, "webhook_secret": webhookSecret, "api_token": apiToken,
		"registration_code": registrationCode,
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(stateFile, state, 0o600); err != nil {
		t.Fatal(err)
	}
	t.Logf("fake Ecopa at %s, control at %s", fake.EcopaURL(), ctl.URL)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	<-ctx.Done()
}

func seedWebhookSecret(t *testing.T, secret string) {
	t.Helper()
	keys, err := secretbox.ParseKeyring(os.Getenv("PALEMO_SECRET_KEYS"))
	if err != nil || keys == nil {
		t.Fatal("PALEMO_SECRET_KEYS is required to seed key_integration")
	}
	dsn := os.Getenv("PALEMO_DB_OWNER_URL")
	if dsn == "" {
		dsn = os.Getenv("MIGRATE_DATABASE_URL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal("owner database unavailable")
	}
	defer pool.Close()
	if err := ecopaconfig.NewStore(pool, keys).SetSecret(ctx, nil, ecopaconfig.KeyIntegration, []byte(secret)); err != nil {
		t.Fatalf("seed key_integration: %v", err)
	}
}
