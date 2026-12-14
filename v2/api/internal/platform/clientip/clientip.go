// Package clientip resolves the client IP address of a request and decides
// whether the immediate peer is a trusted reverse proxy (PLAN §2c:
// TRUSTED_PROXY_CIDRS). It is the single place that interprets
// X-Forwarded-For; rate limiting and request-ID trust both use it.
package clientip

import (
	"net"
	"net/http"
	"net/netip"
	"strings"
)

// maxForwardedHops bounds the X-Forwarded-For entries examined.
const maxForwardedHops = 32

// Resolver holds the trusted proxy prefixes. The zero value and a nil
// *Resolver trust no proxy: the client IP is always the TCP peer.
type Resolver struct {
	trusted []netip.Prefix
}

// New returns a Resolver trusting the given prefixes (config.TrustedProxyCIDRs).
func New(trusted []netip.Prefix) *Resolver {
	return &Resolver{trusted: append([]netip.Prefix(nil), trusted...)}
}

// Peer returns the immediate TCP peer address (r.RemoteAddr); invalid when
// RemoteAddr cannot be parsed.
func Peer(r *http.Request) netip.Addr {
	host := r.RemoteAddr
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	a, err := netip.ParseAddr(host)
	if err != nil {
		return netip.Addr{}
	}
	return a.Unmap().WithZone("")
}

// trustedAddr reports whether a is inside a trusted prefix.
func (rs *Resolver) trustedAddr(a netip.Addr) bool {
	if rs == nil || !a.IsValid() {
		return false
	}
	for _, p := range rs.trusted {
		if p.Contains(a) {
			return true
		}
	}
	return false
}

// PeerTrusted reports whether the immediate peer is a trusted proxy.
func (rs *Resolver) PeerTrusted(r *http.Request) bool { return rs.trustedAddr(Peer(r)) }

// ClientIP returns the client address. X-Forwarded-For is honoured only when
// the peer is a trusted proxy; it is then walked right to left, skipping
// trusted proxies, and the first untrusted address is the client. A
// malformed entry stops the walk (the last trusted hop is used), so a client
// cannot inject an address through a trusted proxy that appends to the header.
func (rs *Resolver) ClientIP(r *http.Request) netip.Addr {
	peer := Peer(r)
	if !rs.trustedAddr(peer) {
		return peer
	}
	hops := forwardedFor(r.Header)
	client := peer
	for i := len(hops) - 1; i >= 0 && len(hops)-i <= maxForwardedHops; i-- {
		a, err := netip.ParseAddr(strings.TrimSpace(hops[i]))
		if err != nil {
			return client
		}
		a = a.Unmap().WithZone("")
		client = a
		if !rs.trustedAddr(a) {
			return a
		}
	}
	return client
}

// Key returns ClientIP as a string for keying (e.g. rate limits); "unknown"
// when no address can be determined.
func (rs *Resolver) Key(r *http.Request) string {
	a := rs.ClientIP(r)
	if !a.IsValid() {
		return "unknown"
	}
	if a.Is6() {
		// One IPv6 client usually controls a whole /64.
		p, _ := a.Prefix(64)
		return p.String()
	}
	return a.String()
}

func forwardedFor(h http.Header) []string {
	var out []string
	for _, v := range h.Values("X-Forwarded-For") {
		out = append(out, strings.Split(v, ",")...)
	}
	return out
}
