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

type boundedKeySet struct {
	url    string
	client *http.Client
	now    func() time.Time

	mu            sync.Mutex
	keys          map[string]*rsa.PublicKey
	fetchedAt     time.Time
	maxAge        time.Duration
	lastFetch     time.Time
	fetchAttempts int
}

const (
	jwksMaxAge     = 24 * time.Hour
	jwksMinMaxAge  = 5 * time.Minute
	jwksStaleLimit = 7 * 24 * time.Hour
	maxKIDLen      = 256
	minRSAKeyBits  = 2048
	maxJWKSKeys    = 50
)

func newBoundedKeySet(url string, c *http.Client, now func() time.Time) *boundedKeySet {
	return &boundedKeySet{url: url, client: c, now: now}
}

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
	if len(h.KeyID) > maxKIDLen {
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

func (k *boundedKeySet) key(ctx context.Context, kid string) (*rsa.PublicKey, error) {
	k.mu.Lock()
	defer k.mu.Unlock()
	now := k.now()
	if k.keys != nil && now.Sub(k.fetchedAt) >= k.maxAge+jwksStaleLimit {
		k.keys = nil
	}
	if key, ok := k.keys[kid]; ok {
		if now.Sub(k.fetchedAt) < k.maxAge || !k.budgetAllows(now) {
			return key, nil
		}
		if staleKeyKeepsServing := k.refresh(ctx, now) != nil; staleKeyKeepsServing {
			return key, nil
		}
		return k.keys[kid], nil
	}
	if !k.budgetAllows(now) {
		return nil, fmt.Errorf("%w: refresh budget spent", ErrKeySetUnavailable)
	}
	if err := k.refresh(ctx, now); err != nil {
		return nil, fmt.Errorf("%w: %w", ErrKeySetUnavailable, err)
	}
	return k.keys[kid], nil
}

func (k *boundedKeySet) budgetAllows(now time.Time) bool {
	minGap := jwksMinRefresh
	if k.keys == nil {
		minGap = jwksRetryWhileNoKeyFetched
	}
	return k.lastFetch.IsZero() || now.Sub(k.lastFetch) >= minGap
}

func (k *boundedKeySet) refresh(ctx context.Context, now time.Time) error {
	k.lastFetch = now
	k.fetchAttempts++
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
		if !ok || pub.N.BitLen() < minRSAKeyBits {
			continue
		}
		out[meta.Kid] = pub
		if len(out) >= maxJWKSKeys {
			break
		}
	}
	return out, cacheMaxAge(hdr.Get("Cache-Control")), nil
}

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

func getJSON(ctx context.Context, c *http.Client, u string, v any) error {
	_, err := getJSONHeader(ctx, c, u, v)
	return err
}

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
