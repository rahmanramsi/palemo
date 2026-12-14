package oidcrp

import (
	"context"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"strings"
	"unicode/utf8"
)

// idTokenJSON is the explicit claim struct (json/v2: case-sensitive names,
// duplicate names rejected, unknown members ignored). A claim of the wrong
// JSON type fails the whole token.
type idTokenJSON struct {
	Sub           string         `json:"sub"`
	Email         string         `json:"email"`
	Name          string         `json:"name"`
	Organization  jsontext.Value `json:"organization"`
	PlatformAdmin *bool          `json:"platform_admin"`
	AppRole       jsontext.Value `json:"app_role"`
	SID           string         `json:"sid"`
	Nonce         jsontext.Value `json:"nonce"`
}

type organizationJSON struct {
	ID   jsontext.Value `json:"id"`
	Name string         `json:"name"`
}

func present(v jsontext.Value) bool { return len(v) > 0 && string(v) != "null" }

// verifyIDToken runs go-oidc Verify (signature with the bounded KeySet:
// RS256 + kid; iss = discovery issuer; aud contains origin(redirect_uri);
// exp; nbf with go-oidc's 5 min leeway) and the extra checks of §6 step 4.
//
// Nonce: Palemo never sends one (Ecopa does not support it), so a token
// that carries a nonce claim was not issued for this request flow (e.g. an
// ID token minted for another RP flow, or a logout token) → rejected.
func (rp *RP) verifyIDToken(ctx context.Context, ps *providerState, raw string) (IDClaims, error) {
	vs := &verifyStatus{}
	tok, err := ps.verifier.Verify(withStatus(ctx, vs), raw)
	if err != nil {
		return IDClaims{}, rp.classify(ctx, "id token", vs, err)
	}
	// tok.Claims uses encoding/json v1; decode the raw payload with json/v2.
	var c idTokenJSON
	if err := rawClaims(tok.Claims, &c); err != nil {
		return IDClaims{}, rp.reject(ctx, "id token", "claims shape")
	}
	if present(c.Nonce) || tok.Nonce != "" {
		return IDClaims{}, rp.reject(ctx, "id token", "unexpected nonce")
	}
	if c.Sub == "" || len(c.Sub) > 255 || tok.Subject != c.Sub {
		return IDClaims{}, rp.reject(ctx, "id token", "sub missing or too long")
	}
	if !validText(c.Sub) {
		return IDClaims{}, rp.reject(ctx, "id token", "sub not printable")
	}
	out := IDClaims{
		Issuer: tok.Issuer, Subject: c.Sub, Email: c.Email, Name: c.Name, SID: c.SID,
		ExpiresAt: tok.Expiry,
	}
	if len(out.SID) > 255 {
		out.SID = "" // not usable as a session key; Ecopa sends none
	}
	if c.PlatformAdmin != nil {
		out.PlatformAdmin = *c.PlatformAdmin
	}
	if present(c.AppRole) {
		var s string
		if err := json.Unmarshal(c.AppRole, &s); err == nil {
			out.AppRole = s
		}
	}
	if present(c.Organization) {
		var o organizationJSON
		if err := json.Unmarshal(c.Organization, &o); err != nil {
			return IDClaims{}, rp.reject(ctx, "id token", "organization shape")
		}
		var id string
		if err := json.Unmarshal(o.ID, &id); err != nil || id == "" || len(id) > 255 || !validText(id) {
			return IDClaims{}, rp.reject(ctx, "id token", "organization.id not a string of 1..255")
		}
		out.Organization = &Organization{ID: id, Name: o.Name}
	}
	return out, nil
}

// rawClaims hands the raw payload to json/v2 through the v1 Claims hook.
func rawClaims(claims func(any) error, v *idTokenJSON) error {
	var raw jsonRaw
	if err := claims(&raw); err != nil {
		return err
	}
	return json.Unmarshal(raw, v)
}

// jsonRaw captures the raw payload from encoding/json v1 (Unmarshaler).
type jsonRaw []byte

func (r *jsonRaw) UnmarshalJSON(b []byte) error {
	*r = append((*r)[:0], b...)
	return nil
}

// validText: valid UTF-8 without control characters.
func validText(s string) bool {
	if !utf8.ValidString(s) {
		return false
	}
	return !strings.ContainsFunc(s, func(r rune) bool { return r < 0x20 || r == 0x7f })
}
