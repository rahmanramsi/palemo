package ecopatest

import (
	"crypto"
	"crypto/hmac"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"math/big"
	"strings"
)

// signingKey is one RSA key with its JWKS kid. Keys are generated at test
// time and never written to disk.
type signingKey struct {
	kid  string
	priv *rsa.PrivateKey
}

func newSigningKey(prefix string) (*signingKey, error) {
	priv, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		return nil, fmt.Errorf("ecopatest: generate rsa key: %w", err)
	}
	return &signingKey{kid: prefix + "-" + randomHex(8), priv: priv}, nil
}

// jwk renders the public key in the shape Ecopa publishes at
// /oauth/jwks.json.
func (k *signingKey) jwk() map[string]string {
	pub := k.priv.PublicKey
	return map[string]string{
		"kty": "RSA",
		"use": "sig",
		"alg": "RS256",
		"kid": k.kid,
		"n":   b64(pub.N.Bytes()),
		"e":   b64(big.NewInt(int64(pub.E)).Bytes()),
	}
}

// publicPEM is the PKIX PEM of the public key (the "secret" of the classic
// HS256 key-confusion attack).
func (k *signingKey) publicPEM() []byte {
	der, err := x509.MarshalPKIXPublicKey(&k.priv.PublicKey)
	if err != nil {
		panic(err) // cannot fail for an RSA key
	}
	return pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der})
}

func b64(p []byte) string { return base64.RawURLEncoding.EncodeToString(p) }

func randomHex(n int) string {
	p := make([]byte, n)
	if _, err := rand.Read(p); err != nil {
		panic(err)
	}
	return hex.EncodeToString(p)
}

// RandomID returns a 26-character upper-case identifier shaped like the
// ULIDs Ecopa uses for event_id / delivery / jti (random, not
// time-ordered).
func RandomID() string {
	const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
	p := make([]byte, 26)
	if _, err := rand.Read(p); err != nil {
		panic(err)
	}
	for i := range p {
		p[i] = alphabet[int(p[i])%len(alphabet)]
	}
	return string(p)
}

// Claims is a JWT payload. Builders return a fresh map the caller may edit
// (delete a claim, change one) before signing.
type Claims map[string]any

// Clone returns a shallow copy.
func (c Claims) Clone() Claims {
	out := make(Claims, len(c))
	for k, v := range c {
		out[k] = v
	}
	return out
}

// signOpts controls the JOSE header and the signature.
type signOpts struct {
	alg        string // RS256 (default), HS256, none
	kid        *string
	key        *signingKey // RS256 key; nil → server's current key
	hmacSecret []byte
	extra      map[string]any
}

// SignOption alters how a token is signed.
type SignOption func(*signOpts)

// WithAlgNone produces an unsigned token (`alg: none`, empty signature).
func WithAlgNone() SignOption { return func(o *signOpts) { o.alg = "none" } }

// WithKID overrides the header kid ("" keeps the header field but empty;
// see WithoutKID to drop it).
func WithKID(kid string) SignOption { return func(o *signOpts) { o.kid = &kid } }

// WithoutKID drops the kid header (go-oidc RemoteKeySet would accept it by
// trying every key; the RP must reject it).
func WithoutKID() SignOption {
	return func(o *signOpts) { empty := ""; o.kid = &empty; o.extra = mergeExtra(o.extra, "-kid", true) }
}

// WithHeader sets an extra JOSE header field.
func WithHeader(k string, v any) SignOption {
	return func(o *signOpts) { o.extra = mergeExtra(o.extra, k, v) }
}

func mergeExtra(m map[string]any, k string, v any) map[string]any {
	if m == nil {
		m = map[string]any{}
	}
	m[k] = v
	return m
}

// encodeJWT builds header.payload.signature.
func encodeJWT(header map[string]any, claims Claims, sign func(input []byte) []byte) string {
	h, err := json.Marshal(header)
	if err != nil {
		panic(err)
	}
	p, err := json.Marshal(claims)
	if err != nil {
		panic(err)
	}
	input := b64(h) + "." + b64(p)
	return input + "." + b64(sign([]byte(input)))
}

func signRS256(k *signingKey) func([]byte) []byte {
	return func(input []byte) []byte {
		sum := sha256.Sum256(input)
		sig, err := rsa.SignPKCS1v15(rand.Reader, k.priv, crypto.SHA256, sum[:])
		if err != nil {
			panic(err)
		}
		return sig
	}
}

func signHS256(secret []byte) func([]byte) []byte {
	return func(input []byte) []byte {
		m := hmac.New(sha256.New, secret)
		m.Write(input)
		return m.Sum(nil)
	}
}

// DecodeClaims decodes the payload of a compact JWT without verifying it
// (test assertions only).
func DecodeClaims(raw string) (Claims, error) {
	parts := strings.Split(raw, ".")
	if len(parts) != 3 {
		return nil, fmt.Errorf("ecopatest: not a compact JWT")
	}
	p, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return nil, err
	}
	var c Claims
	if err := json.Unmarshal(p, &c); err != nil {
		return nil, err
	}
	return c, nil
}

// DecodeHeader decodes the JOSE header of a compact JWT.
func DecodeHeader(raw string) (map[string]any, error) {
	parts := strings.Split(raw, ".")
	if len(parts) != 3 {
		return nil, fmt.Errorf("ecopatest: not a compact JWT")
	}
	p, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return nil, err
	}
	var h map[string]any
	if err := json.Unmarshal(p, &h); err != nil {
		return nil, err
	}
	return h, nil
}
