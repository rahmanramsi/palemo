package clientip

import (
	"net"
	"net/http"
	"net/netip"
	"strings"
)

const maxForwardedHops = 32

const ipv6PrefixBitsOwnedByOneClient = 64

type Resolver struct {
	trusted []netip.Prefix
}

func New(trusted []netip.Prefix) *Resolver {
	return &Resolver{trusted: append([]netip.Prefix(nil), trusted...)}
}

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

func (rs *Resolver) PeerTrusted(r *http.Request) bool { return rs.trustedAddr(Peer(r)) }

func (rs *Resolver) ClientIP(r *http.Request) netip.Addr {
	peer := Peer(r)
	if !rs.trustedAddr(peer) {
		return peer
	}
	hops := forwardedFor(r.Header)
	lastTrustedHop := peer
	for i := len(hops) - 1; i >= 0 && len(hops)-i <= maxForwardedHops; i-- {
		a, err := netip.ParseAddr(strings.TrimSpace(hops[i]))
		if err != nil {
			return lastTrustedHop
		}
		a = a.Unmap().WithZone("")
		lastTrustedHop = a
		if !rs.trustedAddr(a) {
			return a
		}
	}
	return lastTrustedHop
}

func (rs *Resolver) Key(r *http.Request) string {
	a := rs.ClientIP(r)
	if !a.IsValid() {
		return "unknown"
	}
	if a.Is6() {
		p, _ := a.Prefix(ipv6PrefixBitsOwnedByOneClient)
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
