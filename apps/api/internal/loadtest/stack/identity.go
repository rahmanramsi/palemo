package stack

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json/v2"
	"fmt"
	"net/http"
	"net/http/httptest"
	"time"

	"github.com/go-jose/go-jose/v4"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	ecopaconfig "github.com/palemo/palemo/api/internal/ecopa/config"
	"github.com/palemo/palemo/api/internal/loadtest/dataset"
	"github.com/palemo/palemo/api/internal/platform/secretbox"
)

const (
	PublicOrigin = "https://palemo.test"

	signingKeyBits = 2048
	signingKeyID   = "load"
	encryptionKey  = 32
	organization   = "load-organization"
	tokenLifetime  = 10 * time.Minute
)

type Identity struct {
	server *httptest.Server
	signer jose.Signer
	data   *dataset.Data
	keys   string
}

func NewIdentity(data *dataset.Data) (*Identity, error) {
	key, err := rsa.GenerateKey(rand.Reader, signingKeyBits)
	if err != nil {
		return nil, err
	}
	signer, err := jose.NewSigner(jose.SigningKey{Algorithm: jose.RS256, Key: key},
		(&jose.SignerOptions{}).WithType("JWT").WithHeader("kid", signingKeyID))
	if err != nil {
		return nil, err
	}
	raw := make([]byte, encryptionKey)
	_, _ = rand.Read(raw)
	i := &Identity{signer: signer, data: data, keys: "load:" + base64.StdEncoding.EncodeToString(raw)}
	public := jose.JSONWebKeySet{Keys: []jose.JSONWebKey{{Key: &key.PublicKey, KeyID: signingKeyID, Algorithm: string(jose.RS256), Use: "sig"}}}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /.well-known/openid-configuration", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, map[string]any{"issuer": "ecopa", "authorization_endpoint": i.server.URL + "/oauth/authorize",
			"token_endpoint": i.server.URL + "/oauth/token", "jwks_uri": i.server.URL + "/oauth/jwks.json",
			"token_endpoint_auth_methods_supported": []string{"client_secret_post"}, "code_challenge_methods_supported": []string{"S256"}})
	})
	mux.HandleFunc("GET /oauth/jwks.json", func(w http.ResponseWriter, _ *http.Request) { writeJSON(w, public) })
	mux.HandleFunc("POST /oauth/token", i.token)
	i.server = httptest.NewServer(mux)
	return i, nil
}

func writeJSON(w http.ResponseWriter, value any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.MarshalWrite(w, value)
}

func Subject(user int) string { return fmt.Sprintf("load-%d", user) }

func (i *Identity) token(w http.ResponseWriter, r *http.Request) {
	user := -1
	if _, err := fmt.Sscanf(r.PostFormValue("code"), "load-%d", &user); err != nil || user < 0 || user >= len(i.data.Users) {
		http.Error(w, "unknown code", http.StatusBadRequest)
		return
	}
	now, person := time.Now(), i.data.Users[user]
	role := "user"
	if person.Role == dataset.RoleAdmin {
		role = "admin"
	}
	claims, err := json.Marshal(map[string]any{"iss": "ecopa", "aud": PublicOrigin, "sub": Subject(user), "iat": now.Unix(),
		"exp": now.Add(tokenLifetime).Unix(), "email": person.Email, "name": person.Name, "app_role": role, "platform_admin": false,
		"organization": map[string]any{"id": organization, "name": "Organisasi"}})
	if err != nil {
		http.Error(w, "claims", http.StatusInternalServerError)
		return
	}
	signed, err := i.signer.Sign(claims)
	if err != nil {
		http.Error(w, "sign", http.StatusInternalServerError)
		return
	}
	compact, err := signed.CompactSerialize()
	if err != nil {
		http.Error(w, "serialize", http.StatusInternalServerError)
		return
	}
	writeJSON(w, map[string]any{"access_token": "load", "token_type": "Bearer", "expires_in": 600, "id_token": compact})
}

func (i *Identity) Close() { i.server.Close() }

func (i *Identity) Environment() []string {
	return []string{"PALEMO_PUBLIC_ORIGIN=" + PublicOrigin, "PALEMO_SECRET_KEYS=" + i.keys, "PALEMO_ECOPA_ALLOW_INSECURE_HTTP=true"}
}

func (i *Identity) Connect(ctx context.Context, p *Postgres, database string) error {
	keys, err := secretbox.ParseKeyring(i.keys)
	if err != nil {
		return err
	}
	pool, err := pgxpool.New(ctx, p.AppURL(database))
	if err != nil {
		return err
	}
	defer pool.Close()
	store := ecopaconfig.NewStore(pool, keys)
	for key, value := range map[string]string{
		ecopaconfig.KeyRegistrationStatus: ecopaconfig.RegistrationActive, ecopaconfig.KeyIntegrationStatus: ecopaconfig.StatusOn,
		ecopaconfig.KeyEcopaURL: i.server.URL, ecopaconfig.KeyBaseURL: PublicOrigin,
		ecopaconfig.KeyRedirectURI: ecopaconfig.CallbackURL(PublicOrigin),
	} {
		if err := store.Set(ctx, pool, key, value); err != nil {
			return err
		}
	}
	for _, key := range []string{ecopaconfig.KeyClientID, ecopaconfig.KeyClientSecret, ecopaconfig.KeyIntegration} {
		if err := store.SetSecret(ctx, pool, key, []byte("load-"+key)); err != nil {
			return err
		}
	}
	conn, err := pgx.Connect(ctx, p.SuperuserURL(database))
	if err != nil {
		return err
	}
	defer func() { _ = conn.Close(context.WithoutCancel(ctx)) }()
	if _, err := conn.Exec(ctx, "UPDATE tenants SET ecopa_organization_id = $2 WHERE id = $1", i.data.Tenant, organization); err != nil {
		return err
	}
	batch := &pgx.Batch{}
	for n, u := range i.data.Users {
		batch.Queue("UPDATE users SET ecopa_sub = $2 WHERE id = $1", u.ID, Subject(n))
	}
	return conn.SendBatch(ctx, batch).Close()
}
