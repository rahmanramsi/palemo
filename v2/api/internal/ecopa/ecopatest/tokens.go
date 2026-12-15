package ecopatest

import (
	"time"
)

const BackchannelLogoutEvent = "http://schemas.openid.net/event/backchannel-logout"

func (s *Server) audience() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.o.Audience != "" {
		return s.o.Audience
	}
	return Origin(s.o.RedirectURI)
}

func (s *Server) now() time.Time {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.o.Now()
}

func (s *Server) IDTokenClaims(id Identity) Claims {
	now := s.now()
	s.mu.Lock()
	iss := s.o.Issuer
	s.mu.Unlock()
	c := Claims{
		"iss":            iss,
		"aud":            s.audience(),
		"iat":            now.Unix(),
		"nbf":            now.Unix(),
		"exp":            now.Add(10 * time.Minute).Unix(),
		"jti":            RandomID(),
		"name":           id.Name,
		"email":          id.Email,
		"role":           id.role(),
		"app_role":       id.appRole(),
		"app_scopes":     []string{},
		"divisions":      []string{},
		"organization":   id.Organization,
		"platform_admin": id.PlatformAdmin,
	}
	if id.Sub != "" {
		c["sub"] = id.Sub
	}
	return c
}

func (s *Server) LogoutTokenClaims(sub string) Claims {
	now := s.now()
	s.mu.Lock()
	iss := s.o.Issuer
	s.mu.Unlock()
	return Claims{
		"iss":    iss,
		"aud":    s.audience(),
		"iat":    now.Unix(),
		"exp":    now.Add(5 * time.Minute).Unix(),
		"jti":    RandomID(),
		"sub":    sub,
		"events": map[string]any{BackchannelLogoutEvent: map[string]any{}},
	}
}

func (s *Server) Sign(c Claims, opts ...SignOption) string {
	var o signOpts
	for _, f := range opts {
		f(&o)
	}
	s.mu.Lock()
	key := o.key
	if key == nil {
		key = s.keys[0]
	}
	s.mu.Unlock()
	header := map[string]any{"typ": "JWT", "alg": "RS256", "kid": key.kid}
	if o.kid != nil {
		header["kid"] = *o.kid
	}
	for k, v := range o.extra {
		if len(k) > 1 && k[0] == '-' {
			delete(header, k[1:])
			continue
		}
		header[k] = v
	}
	switch o.alg {
	case "none":
		header["alg"] = "none"
		delete(header, "kid")
		return encodeJWT(header, c, func([]byte) []byte { return nil })
	case "HS256":
		header["alg"] = "HS256"
		return encodeJWT(header, c, signHS256(o.hmacSecret))
	default:
		return encodeJWT(header, c, signRS256(key))
	}
}

func (s *Server) withHS256PublicKey() SignOption {
	s.mu.Lock()
	secret := s.keys[0].publicPEM()
	s.mu.Unlock()
	return func(o *signOpts) { o.alg = "HS256"; o.hmacSecret = secret }
}

func (s *Server) withForeignKey() SignOption {
	s.mu.Lock()
	if s.foreign == nil {
		k, err := newSigningKey("foreign")
		if err != nil {
			s.mu.Unlock()
			panic(err)
		}
		s.foreign = k
	}
	k := s.foreign
	s.mu.Unlock()
	return func(o *signOpts) { o.key = k }
}

func (s *Server) ForeignKIDToken(c Claims) string {
	return s.Sign(c, s.withForeignKey(), WithKID("unknown-"+randomHex(6)))
}

func (s *Server) IDToken(id Identity) string { return s.Sign(s.IDTokenClaims(id)) }

func (s *Server) LogoutToken(sub string) string { return s.Sign(s.LogoutTokenClaims(sub)) }

func (s *Server) LogoutTokenWithJTI(sub, jti string) string {
	c := s.LogoutTokenClaims(sub)
	c["jti"] = jti
	return s.Sign(c)
}

type BadIDToken string

const (
	IDAlgNone         BadIDToken = "alg_none"
	IDHS256PublicKey  BadIDToken = "hs256_public_key_secret"
	IDForeignKID      BadIDToken = "foreign_kid"
	IDEmptyKID        BadIDToken = "empty_kid"
	IDMissingKID      BadIDToken = "missing_kid"
	IDWrongIssuer     BadIDToken = "wrong_iss"
	IDWrongAudience   BadIDToken = "wrong_aud"
	IDAudClientIDOnly BadIDToken = "aud_client_id_only"
	IDExpired         BadIDToken = "expired"
	IDNotBeforeFuture BadIDToken = "nbf_future"
	IDMissingSub      BadIDToken = "missing_sub"
	IDEmptySub        BadIDToken = "empty_sub"
	IDBadSignature    BadIDToken = "bad_signature"
)

const IDWithNonce BadIDToken = "with_nonce"

func AllBadIDTokens() []BadIDToken {
	return []BadIDToken{IDAlgNone, IDHS256PublicKey, IDForeignKID, IDEmptyKID, IDMissingKID,
		IDWrongIssuer, IDWrongAudience, IDAudClientIDOnly, IDExpired, IDNotBeforeFuture,
		IDMissingSub, IDEmptySub, IDBadSignature}
}

func (s *Server) BadIDTokenFor(kind BadIDToken, id Identity, aud string) string {
	c := s.IDTokenClaims(id)
	if aud != "" {
		c["aud"] = aud
	}
	now := s.now()
	switch kind {
	case IDAlgNone:
		return s.Sign(c, WithAlgNone())
	case IDHS256PublicKey:
		return s.Sign(c, s.withHS256PublicKey())
	case IDForeignKID:
		return s.Sign(c, s.withForeignKey())
	case IDEmptyKID:
		return s.Sign(c, WithKID(""))
	case IDMissingKID:
		return s.Sign(c, WithoutKID())
	case IDWrongIssuer:
		c["iss"] = "https://evil.example"
	case IDWrongAudience:
		c["aud"] = "https://other-app.example"
	case IDAudClientIDOnly:
		c["aud"] = s.Options().ClientID
	case IDExpired:
		c["iat"] = now.Add(-30 * time.Minute).Unix()
		c["nbf"] = now.Add(-30 * time.Minute).Unix()
		c["exp"] = now.Add(-20 * time.Minute).Unix()
	case IDNotBeforeFuture:
		c["nbf"] = now.Add(nbfBeyondGoOIDCLeeway).Unix()
		c["exp"] = now.Add(20 * time.Minute).Unix()
	case IDMissingSub:
		delete(c, "sub")
	case IDEmptySub:
		c["sub"] = ""
	case IDWithNonce:
		c["nonce"] = randomHex(16)
	case IDBadSignature:
		tok := s.Sign(c)
		return flipLastSigByte(tok)
	}
	return s.Sign(c)
}

type BadLogoutToken string

const (
	LogoutMissingEvents   BadLogoutToken = "missing_events"
	LogoutWrongEvent      BadLogoutToken = "wrong_event"
	LogoutMissingJTI      BadLogoutToken = "missing_jti"
	LogoutMissingExp      BadLogoutToken = "missing_exp"
	LogoutMissingIat      BadLogoutToken = "missing_iat"
	LogoutIatFuture       BadLogoutToken = "iat_future"
	LogoutIatTooOld       BadLogoutToken = "iat_too_old"
	LogoutExpired         BadLogoutToken = "expired"
	LogoutWithNonce       BadLogoutToken = "with_nonce"
	LogoutWrongIssuer     BadLogoutToken = "wrong_iss"
	LogoutWrongAudience   BadLogoutToken = "wrong_aud"
	LogoutMissingSub      BadLogoutToken = "missing_sub"
	LogoutAlgNone         BadLogoutToken = "alg_none"
	LogoutHS256PublicKey  BadLogoutToken = "hs256_public_key_secret"
	LogoutForeignKID      BadLogoutToken = "foreign_kid"
	LogoutEmptyKID        BadLogoutToken = "empty_kid"
	LogoutIDTokenAsLogout BadLogoutToken = "id_token_as_logout" //nolint:gosec
)

func AllBadLogoutTokens() []BadLogoutToken {
	return []BadLogoutToken{LogoutMissingEvents, LogoutWrongEvent, LogoutMissingJTI, LogoutMissingExp,
		LogoutMissingIat, LogoutIatFuture, LogoutIatTooOld, LogoutExpired, LogoutWithNonce,
		LogoutWrongIssuer, LogoutWrongAudience, LogoutMissingSub, LogoutAlgNone, LogoutHS256PublicKey,
		LogoutForeignKID, LogoutEmptyKID, LogoutIDTokenAsLogout}
}

func (s *Server) BadLogoutTokenFor(kind BadLogoutToken, sub string) string {
	c := s.LogoutTokenClaims(sub)
	now := s.now()
	switch kind {
	case LogoutMissingEvents:
		delete(c, "events")
	case LogoutWrongEvent:
		c["events"] = map[string]any{"http://schemas.openid.net/event/other": map[string]any{}}
	case LogoutMissingJTI:
		delete(c, "jti")
	case LogoutMissingExp:
		delete(c, "exp")
	case LogoutMissingIat:
		delete(c, "iat")
	case LogoutIatFuture:
		c["iat"] = now.Add(10 * time.Minute).Unix()
		c["exp"] = now.Add(15 * time.Minute).Unix()
	case LogoutIatTooOld:
		c["iat"] = now.Add(-20 * time.Minute).Unix()
	case LogoutExpired:
		c["iat"] = now.Add(-9 * time.Minute).Unix()
		c["exp"] = now.Add(-4 * time.Minute).Unix()
	case LogoutWithNonce:
		c["nonce"] = randomHex(16)
	case LogoutWrongIssuer:
		c["iss"] = "https://evil.example"
	case LogoutWrongAudience:
		c["aud"] = "https://other-app.example"
	case LogoutMissingSub:
		delete(c, "sub")
	case LogoutAlgNone:
		return s.Sign(c, WithAlgNone())
	case LogoutHS256PublicKey:
		return s.Sign(c, s.withHS256PublicKey())
	case LogoutForeignKID:
		return s.Sign(c, s.withForeignKey())
	case LogoutEmptyKID:
		return s.Sign(c, WithKID(""))
	case LogoutIDTokenAsLogout:
		return s.IDToken(Identity{Sub: sub, Email: "x@example.test", Name: "X"})
	}
	return s.Sign(c)
}

const nbfBeyondGoOIDCLeeway = 10 * time.Minute

func flipLastSigByte(tok string) string {
	b := []byte(tok)
	lastCharFreeOfPaddingBits := len(b) - 2
	if b[lastCharFreeOfPaddingBits] == 'A' {
		b[lastCharFreeOfPaddingBits] = 'B'
	} else {
		b[lastCharFreeOfPaddingBits] = 'A'
	}
	return string(b)
}
