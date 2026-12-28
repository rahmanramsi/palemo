package oidcrp

import (
	"context"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"strings"
	"unicode/utf8"
)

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

func (rp *RP) verifyIDToken(ctx context.Context, ps *providerState, raw string) (IDClaims, error) {
	vs := &verifyStatus{}
	tok, err := ps.verifier.Verify(withStatus(ctx, vs), raw)
	if err != nil {
		return IDClaims{}, rp.classify(ctx, "id token", vs, err)
	}
	var c idTokenJSON
	if err := rawClaims(tok.Claims, &c); err != nil {
		return IDClaims{}, rp.reject(ctx, "id token", "claims shape")
	}
	if present(c.Nonce) || tok.Nonce != "" {
		return IDClaims{}, rp.reject(ctx, "id token", "unexpected nonce")
	}
	if c.Sub == "" || len(c.Sub) > maxClaimLen || tok.Subject != c.Sub {
		return IDClaims{}, rp.reject(ctx, "id token", "sub missing or too long")
	}
	if !isUTF8WithoutControlChars(c.Sub) {
		return IDClaims{}, rp.reject(ctx, "id token", "sub not printable")
	}
	out := IDClaims{
		Issuer: tok.Issuer, Subject: c.Sub, Email: c.Email, Name: c.Name, SID: c.SID,
		ExpiresAt: tok.Expiry,
	}
	if len(out.SID) > maxClaimLen {
		out.SID = ""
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
		if err := json.Unmarshal(o.ID, &id); err != nil || id == "" || len(id) > maxClaimLen || !isUTF8WithoutControlChars(id) {
			return IDClaims{}, rp.reject(ctx, "id token", "organization.id not a string of 1..255")
		}
		out.Organization = &Organization{ID: id, Name: o.Name}
	}
	return out, nil
}

func rawClaims(claims func(any) error, v *idTokenJSON) error {
	var raw jsonRaw
	if err := claims(&raw); err != nil {
		return err
	}
	return json.Unmarshal(raw, v)
}

type jsonRaw []byte

func (r *jsonRaw) UnmarshalJSON(b []byte) error {
	*r = append((*r)[:0], b...)
	return nil
}

func isUTF8WithoutControlChars(s string) bool {
	if !utf8.ValidString(s) {
		return false
	}
	return !strings.ContainsFunc(s, func(r rune) bool { return r < 0x20 || r == 0x7f })
}
