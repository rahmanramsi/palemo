package clientip_test

import (
	"net/http"
	"net/http/httptest"
	"net/netip"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/platform/clientip"
	"github.com/palemo/palemo/v2/api/internal/platform/middleware"
)

// TestForwardedHeadersOnlyFromTrustedProxies: X-Forwarded-For and
// X-Request-Id from an untrusted peer are ignored (spoofing guard).
func TestForwardedHeadersOnlyFromTrustedProxies(t *testing.T) {
	t.Parallel()
	rs := clientip.New([]netip.Prefix{netip.MustParsePrefix("10.0.0.0/8")})
	cases := []struct {
		name, peer, xff, want string
	}{
		{"untrusted peer ignores XFF", "203.0.113.9:1234", "1.2.3.4", "203.0.113.9"},
		{"trusted peer uses XFF", "10.0.0.1:1234", "198.51.100.7", "198.51.100.7"},
		{"client-prepended entries ignored", "10.0.0.1:1234", "1.2.3.4, 198.51.100.7", "198.51.100.7"},
		{"trusted hops skipped", "10.0.0.1:1234", "198.51.100.7, 10.0.0.2", "198.51.100.7"},
		{"malformed entry stops walk", "10.0.0.1:1234", "198.51.100.7, garbage", "10.0.0.1"},
		{"no XFF", "10.0.0.1:1234", "", "10.0.0.1"},
	}
	for _, tc := range cases {
		r := httptest.NewRequest(http.MethodGet, "/", nil)
		r.RemoteAddr = tc.peer
		if tc.xff != "" {
			r.Header.Set("X-Forwarded-For", tc.xff)
		}
		if got := rs.ClientIP(r).String(); got != tc.want {
			t.Errorf("%s: ClientIP = %s, want %s", tc.name, got, tc.want)
		}
	}
	if (*clientip.Resolver)(nil).PeerTrusted(httptest.NewRequest(http.MethodGet, "/", nil)) {
		t.Error("nil resolver must trust no peer")
	}

	h := middleware.RequestIDTrusting(rs)(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	for _, tc := range []struct {
		peer, id string
		keep     bool
	}{
		{"203.0.113.9:1", "forged-id", false},
		{"10.0.0.1:1", "proxy-id.1", true},
		{"10.0.0.1:1", "bad id\n", false},
	} {
		r := httptest.NewRequest(http.MethodGet, "/", nil)
		r.RemoteAddr = tc.peer
		r.Header.Set("X-Request-Id", tc.id)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if got := w.Header().Get("X-Request-Id"); (got == tc.id) != tc.keep || got == "" {
			t.Errorf("peer %s id %q: echoed %q, keep=%v", tc.peer, tc.id, got, tc.keep)
		}
	}
}
