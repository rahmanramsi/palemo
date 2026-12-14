// Package fakeecopa runs the ecopatest fake Ecopa as a standalone process for
// manual smoke tests against a running API. Test-only: the package has no
// non-test files, so it never enters a production binary, and the test is
// skipped unless FAKEECOPA_STATE_FILE is set.
//
//	go test -c -o /tmp/fakeecopa.test ./internal/ecopa/ecopatest/cmd/fakeecopa
//	FAKEECOPA_STATE_FILE=/tmp/x/state.json FAKEECOPA_REDIRECT_URI=http://127.0.0.1:8082/auth/ecopa/callback \
//	  /tmp/fakeecopa.test -test.run TestServe -test.timeout 0
//
// The state file (mode 0600) holds ecopa_url, control_url and the generated
// dev credentials (client id/secret, webhook key_integration, API token).
// With FAKEECOPA_SEED_WEBHOOK_SECRET=1 the webhook secret is also stored as
// key_integration (encrypted with PALEMO_SECRET_KEYS) through the owner DSN
// (PALEMO_DB_OWNER_URL, else MIGRATE_DATABASE_URL) — use a scratch database.
//
// Control API (127.0.0.1 only): POST /identity {sub, organization, email,
// name, platform_admin, app_role}; POST /accesses [identity…] (active App
// Access list of the company API); GET /logout-token?sub=; GET
// /last-authorize; POST /advertise-pkce?on=true|false. It stops on SIGINT or
// SIGTERM.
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
	webhookSecret := randHex(t, 32) // 64 lowercase hex characters, like Ecopa's key_integration
	apiToken := "fake-api-" + randHex(t, 16)
	fake := ecopatest.New(t, ecopatest.Options{ClientID: clientID, RedirectURI: redirect, APIToken: apiToken})

	if os.Getenv("FAKEECOPA_SEED_WEBHOOK_SECRET") == "1" {
		seedWebhookSecret(t, webhookSecret)
	}

	mux := http.NewServeMux()
	mux.HandleFunc("POST /identity", func(w http.ResponseWriter, r *http.Request) {
		var in identityIn
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(&in); err != nil {
			http.Error(w, "bad identity", http.StatusBadRequest)
			return
		}
		fake.SetIdentity(ecopatest.Identity{Sub: in.Sub, Organization: in.Organization, Email: in.Email,
			Name: in.Name, PlatformAdmin: in.PlatformAdmin, AppRole: in.AppRole})
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("POST /accesses", func(w http.ResponseWriter, r *http.Request) {
		var in []identityIn
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&in); err != nil {
			http.Error(w, "bad accesses", http.StatusBadRequest)
			return
		}
		list := make([]ecopatest.Access, 0, len(in))
		for _, a := range in {
			list = append(list, ecopatest.Access{GrantedAt: time.Now().Add(-time.Hour), User: ecopatest.Identity{Sub: a.Sub,
				Organization: a.Organization, Email: a.Email, Name: a.Name, PlatformAdmin: a.PlatformAdmin, AppRole: a.AppRole}})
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
	ctl := httptest.NewServer(mux)
	defer ctl.Close()

	state, err := json.Marshal(map[string]string{
		"ecopa_url": fake.EcopaURL(), "control_url": ctl.URL, "client_id": clientID,
		"client_secret": fake.Options().ClientSecret, "webhook_secret": webhookSecret, "api_token": apiToken,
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
