package oidcrp

import (
	"context"
	"crypto/rsa"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"encoding/json/jsontext"
	"encoding/json/v2"

	jose "github.com/go-jose/go-jose/v4"
)

// boundedKeySet is the oidc.KeySet used by every verifier (ECOPA.md §2).
// go-oidc's RemoteKeySet cannot be bounded from outside (its cache is
// private and it refetches JWKS on EVERY unknown kid, and accepts tokens
// without kid), so this key set keeps its own cache:
//   - the JWS must have exactly one signature, alg RS256 and a non-empty kid;
//   - a known kid is verified against the cached key only (no fetch);
//   - an unknown kid triggers at most one JWKS fetch per 60 s (10 s while
//     no key was ever fetched), serialized, 5 s HTTP timeout; an unknown kid
//     while the budget is spent is "unavailable" (503, retryable), not invalid;
//   - fetch failures are reported through verifyStatus (go-oidc flattens
//     the error) so back-channel logout can answer 503;
//   - the cached set expires after Cache-Control max-age (clamped to
//     [jwksMinMaxAge, jwksMaxAge], default jwksMaxAge): a known kid on an
//     expired set triggers a refetch within the same 60 s budget and the set
//     is replaced wholesale, so a key Ecopa removed from jwks_uri stops
//     verifying. The floor keeps no-store / no-cache / max-age=0 from making
//     every verification (after each 60 s) a synchronous fetch under mu;
//   - when that refetch fails the stale keys keep serving, but only for
//     jwksStaleLimit past max-age: after that the cache is dropped and every
//     kid fails closed as "unavailable" (503, retryable) until a fetch
//     succeeds, so a key Ecopa removed (e.g. compromised) is not trusted
//     indefinitely while the JWKS fetch is failing or blocked.
type boundedKeySet struct {
	url    string
	client *http.Client
	now    func() time.Time

	mu        sync.Mutex // serializes fetches
	keys      map[string]*rsa.PublicKey
	fetchedAt time.Time     // when keys was last replaced by a successful fetch
	maxAge    time.Duration // lifetime of keys (Cache-Control max-age, ≤ jwksMaxAge)
	lastFetch time.Time
	fetches   int // number of JWKS fetch attempts (tests)
}

const (
	// jwksMaxAge bounds how long a fetched JWKS is trusted without a refetch
	// (also the cap on the response's Cache-Control max-age).
	jwksMaxAge = 24 * time.Hour
	// jwksMinMaxAge is the floor on the response's Cache-Control max-age
	// (no-store / no-cache / max-age=0 included).
	jwksMinMaxAge = 5 * time.Minute
	// jwksStaleLimit bounds stale-on-failure: cached keys are not trusted
	// more than this long past their max age.
	jwksStaleLimit = 7 * 24 * time.Hour
)

func newBoundedKeySet(url string, c *http.Client, now func() time.Time) *boundedKeySet {
	return &boundedKeySet{url: url, client: c, now: now}
}

// verifyStatus carries what go-oidc's error wrapping loses.
type verifyStatus struct {
	unavailable bool
	reason      string
}

type statusKey struct{}

func withStatus(ctx context.Context, vs *verifyStatus) context.Context {
	return context.WithValue(ctx, statusKey{}, vs)
}

func statusFrom(ctx context.Context) *verifyStatus {
	if vs, ok := ctx.Value(statusKey{}).(*verifyStatus); ok {
		return vs
	}
	return &verifyStatus{}
}

var errReject = errors.New("oidcrp: signature rejected")

// VerifySignature implements oidc.KeySet.
func (k *boundedKeySet) VerifySignature(ctx context.Context, jwt string) ([]byte, error) {
	vs := statusFrom(ctx)
	jws, err := jose.ParseSignedCompact(jwt, []jose.SignatureAlgorithm{jose.RS256})
	if err != nil {
		vs.reason = "malformed or alg not RS256"
		return nil, errReject
	}
	if len(jws.Signatures) != 1 {
		vs.reason = "not exactly one signature"
		return nil, errReject
	}
	h := jws.Signatures[0].Header
	if h.Algorithm != string(jose.RS256) {
		vs.reason = "alg not RS256"
		return nil, errReject
	}
	if h.KeyID == "" {
		vs.reason = "kid missing"
		return nil, errReject
	}
	if len(h.KeyID) > 256 {
		vs.reason = "kid too long"
		return nil, errReject
	}
	key, err := k.key(ctx, h.KeyID)
	if err != nil {
		vs.unavailable = true
		return nil, err
	}
	if key == nil {
		vs.reason = "unknown kid"
		return nil, errReject
	}
	payload, err := jws.Verify(key)
	if err != nil {
		vs.reason = "bad signature"
		return nil, errReject
	}
	return payload, nil
}

// key returns the cached key for kid, refreshing the JWKS when kid is
// unknown and the refresh budget allows. (nil, nil) = kid unknown right
// after a fetch. ErrKeySetUnavailable = fetch failed, or the kid is unknown
// and the refresh budget is spent (retry later).
func (k *boundedKeySet) key(ctx context.Context, kid string) (*rsa.PublicKey, error) {
	k.mu.Lock()
	defer k.mu.Unlock()
	now := k.now()
	if k.keys != nil && now.Sub(k.fetchedAt) >= k.maxAge+jwksStaleLimit {
		// Stale-on-failure exhausted: drop the cache and fail closed. Every
		// kid now takes the unknown-kid path (fetch within the budget, else
		// unavailable); the empty-cache retry gap applies.
		k.keys = nil
	}
	if key, ok := k.keys[kid]; ok {
		if now.Sub(k.fetchedAt) < k.maxAge || !k.budgetAllows(now) {
			return key, nil
		}
		// Expired set: refetch and replace it wholesale. On failure keep
		// serving the stale keys (the budget bounds the retries) until
		// jwksStaleLimit past max age (checked above).
		if err := k.refresh(ctx, now); err != nil {
			return key, nil //nolint:nilerr // stale-on-failure: the cached key stays valid until a fetch succeeds
		}
		return k.keys[kid], nil // nil: kid removed from the JWKS → unknown
	}
	if !k.budgetAllows(now) {
		// The kid may belong to a key Ecopa rotated in after our last fetch:
		// answer "unavailable" (callers → 503, Ecopa retries after its
		// backoff, when the budget allows a fetch) instead of a permanent
		// invalid_token. Only a kid still missing right after a fetch is
		// rejected as unknown.
		return nil, fmt.Errorf("%w: refresh budget spent", ErrKeySetUnavailable)
	}
	if err := k.refresh(ctx, now); err != nil {
		return nil, fmt.Errorf("%w: %w", ErrKeySetUnavailable, err)
	}
	return k.keys[kid], nil
}

// budgetAllows: a JWKS fetch is allowed now (k.mu held).
func (k *boundedKeySet) budgetAllows(now time.Time) bool {
	minGap := jwksMinRefresh
	if k.keys == nil {
		minGap = jwksEmptyRetry
	}
	return k.lastFetch.IsZero() || now.Sub(k.lastFetch) >= minGap
}

// refresh fetches the JWKS and replaces the cache on success (k.mu held).
func (k *boundedKeySet) refresh(ctx context.Context, now time.Time) error {
	k.lastFetch = now
	k.fetches++
	keys, maxAge, err := k.fetch(ctx)
	if err != nil {
		return err
	}
	k.keys, k.fetchedAt, k.maxAge = keys, now, maxAge
	return nil
}

func (k *boundedKeySet) fetch(ctx context.Context) (map[string]*rsa.PublicKey, time.Duration, error) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), httpTimeout)
	defer cancel()
	var raw struct {
		Keys []jsontext.Value `json:"keys"`
	}
	hdr, err := getJSONHeader(ctx, k.client, k.url, &raw)
	if err != nil {
		return nil, 0, err
	}
	out := make(map[string]*rsa.PublicKey, len(raw.Keys))
	for _, b := range raw.Keys {
		var meta struct {
			Kid string `json:"kid"`
			Use string `json:"use"`
			Alg string `json:"alg"`
			Kty string `json:"kty"`
		}
		if err := json.Unmarshal(b, &meta); err != nil || meta.Kid == "" || meta.Kty != "RSA" ||
			(meta.Use != "" && meta.Use != "sig") || (meta.Alg != "" && meta.Alg != "RS256") {
			continue
		}
		var jwk jose.JSONWebKey
		if err := jwk.UnmarshalJSON(b); err != nil {
			continue
		}
		pub, ok := jwk.Key.(*rsa.PublicKey)
		if !ok || pub.N.BitLen() < 2048 {
			continue
		}
		out[meta.Kid] = pub
		if len(out) >= 50 {
			break
		}
	}
	return out, cacheMaxAge(hdr.Get("Cache-Control")), nil
}

// cacheMaxAge is the Cache-Control max-age of a JWKS response clamped to
// [jwksMinMaxAge, jwksMaxAge] (default jwksMaxAge when absent or
// malformed). no-store / no-cache / max-age below the floor give
// jwksMinMaxAge: a removed key stops verifying within minutes, without a
// synchronous refetch on every verification.
func cacheMaxAge(cc string) time.Duration {
	for d := range strings.SplitSeq(cc, ",") {
		d = strings.ToLower(strings.TrimSpace(d))
		if d == "no-store" || d == "no-cache" {
			return jwksMinMaxAge
		}
		v, ok := strings.CutPrefix(d, "max-age=")
		if !ok {
			continue
		}
		n, err := strconv.ParseInt(strings.Trim(v, `"`), 10, 64)
		if err != nil || n < 0 {
			continue
		}
		if n >= int64(jwksMaxAge/time.Second) {
			return jwksMaxAge
		}
		return max(time.Duration(n)*time.Second, jwksMinMaxAge)
	}
	return jwksMaxAge
}

// getJSON GETs u and decodes a JSON body (status 200, JSON content type,
// ≤ 256 KiB). Errors never contain the body.
func getJSON(ctx context.Context, c *http.Client, u string, v any) error {
	_, err := getJSONHeader(ctx, c, u, v)
	return err
}

// getJSONHeader is getJSON that also returns the response headers.
func getJSONHeader(ctx context.Context, c *http.Client, u string, v any) (http.Header, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return nil, errors.New("bad url")
	}
	req.Header.Set("Accept", "application/json")
	resp, err := c.Do(req)
	if err != nil {
		return nil, errors.New("transport error")
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, maxMetadataBytes))
		return nil, fmt.Errorf("status %d", resp.StatusCode)
	}
	if mt, _, _ := mime.ParseMediaType(resp.Header.Get("Content-Type")); mt != "application/json" && mt != "application/jwk-set+json" {
		return nil, errors.New("not json")
	}
	b, err := io.ReadAll(io.LimitReader(resp.Body, maxMetadataBytes+1))
	if err != nil {
		return nil, errors.New("read error")
	}
	if len(b) > maxMetadataBytes {
		return nil, errors.New("response too large")
	}
	if err := json.Unmarshal(b, v); err != nil {
		return nil, errors.New("invalid json")
	}
	return resp.Header, nil
}
