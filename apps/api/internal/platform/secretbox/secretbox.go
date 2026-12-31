package secretbox

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"log/slog"
	"regexp"
	"strings"
)

const Version = "v1"

const KeySize = 32

var keyIDRe = regexp.MustCompile(`^[A-Za-z0-9_-]{1,32}$`)

var ErrNoKeys = errors.New("secretbox: no secret keys configured (PALEMO_SECRET_KEYS)")

var ErrDecrypt = errors.New("secretbox: cannot decrypt value")

var ErrUnknownKey = errors.New("secretbox: value sealed with an unknown key id")

type key struct {
	id              string
	aead            cipher.AEAD
	oneByteRepeated bool
}

type Keyring struct {
	keys []key
}

func ParseKeyring(s string) (*Keyring, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil, nil
	}
	kr := &Keyring{}
	seen := map[string]bool{}
	for i, part := range strings.Split(s, ",") {
		part = strings.TrimSpace(part)
		id, b64, ok := strings.Cut(part, ":")
		if !ok || !keyIDRe.MatchString(id) {
			return nil, fmt.Errorf("secretbox: key %d must be <key_id>:<base64>, key_id [A-Za-z0-9_-]{1,32}", i+1)
		}
		if seen[id] {
			return nil, fmt.Errorf("secretbox: duplicate key id %q", id)
		}
		seen[id] = true
		raw, err := decodeKey(b64)
		if err != nil || len(raw) != KeySize {
			return nil, fmt.Errorf("secretbox: key %q must be %d bytes of base64", id, KeySize)
		}
		block, err := aes.NewCipher(raw)
		if err != nil {
			return nil, fmt.Errorf("secretbox: key %q: invalid AES key", id)
		}
		aead, err := cipher.NewGCM(block)
		if err != nil {
			return nil, fmt.Errorf("secretbox: key %q: %w", id, err)
		}
		kr.keys = append(kr.keys, key{id: id, aead: aead, oneByteRepeated: bytes.Count(raw, raw[:1]) == KeySize})
	}
	return kr, nil
}

func decodeKey(s string) ([]byte, error) {
	s = strings.TrimSpace(s)
	for _, enc := range []*base64.Encoding{base64.StdEncoding, base64.RawStdEncoding, base64.URLEncoding, base64.RawURLEncoding} {
		if b, err := enc.DecodeString(s); err == nil {
			return b, nil
		}
	}
	return nil, errors.New("not base64")
}

func (k *Keyring) IDs() []string {
	if k == nil {
		return nil
	}
	out := make([]string, len(k.keys))
	for i, x := range k.keys {
		out[i] = x.id
	}
	return out
}

func (k *Keyring) GuessableID() (string, bool) {
	if k == nil {
		return "", false
	}
	for _, x := range k.keys {
		if x.oneByteRepeated {
			return x.id, true
		}
	}
	return "", false
}

func (k *Keyring) PrimaryID() string {
	if k == nil || len(k.keys) == 0 {
		return ""
	}
	return k.keys[0].id
}

func (k *Keyring) Seal(nameBoundAsAAD string, plaintext []byte) (string, error) {
	if k == nil || len(k.keys) == 0 {
		return "", ErrNoKeys
	}
	primary := k.keys[0]
	nonce := make([]byte, primary.aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", fmt.Errorf("secretbox: nonce: %w", err)
	}
	out := primary.aead.Seal(nonce, nonce, plaintext, []byte(nameBoundAsAAD))
	return Version + ":" + primary.id + ":" + base64.RawURLEncoding.EncodeToString(out), nil
}

func IsSealed(value string) bool {
	_, _, _, ok := split(value)
	return ok
}

func KeyID(value string) (string, bool) {
	_, id, _, ok := split(value)
	return id, ok
}

func split(value string) (ver, id, payload string, ok bool) {
	ver, rest, ok1 := strings.Cut(value, ":")
	id, payload, ok2 := strings.Cut(rest, ":")
	if !ok1 || !ok2 || ver != Version || !keyIDRe.MatchString(id) || payload == "" {
		return "", "", "", false
	}
	return ver, id, payload, true
}

func (k *Keyring) Open(nameBoundAsAAD, value string) (Secret, error) {
	if k == nil || len(k.keys) == 0 {
		return Secret{}, ErrNoKeys
	}
	_, id, payload, ok := split(value)
	if !ok {
		return Secret{}, ErrDecrypt
	}
	var aead cipher.AEAD
	for _, x := range k.keys {
		if x.id == id {
			aead = x.aead
			break
		}
	}
	if aead == nil {
		return Secret{}, ErrUnknownKey
	}
	raw, err := base64.RawURLEncoding.DecodeString(payload)
	if err != nil || len(raw) < aead.NonceSize()+aead.Overhead() {
		return Secret{}, ErrDecrypt
	}
	ns := aead.NonceSize()
	pt, err := aead.Open(nil, raw[:ns], raw[ns:], []byte(nameBoundAsAAD))
	if err != nil {
		return Secret{}, ErrDecrypt
	}
	return Secret{b: pt}, nil
}

type Secret struct{ b []byte }

func NewSecret(b []byte) Secret { return Secret{b: b} }

func (s Secret) Bytes() []byte { return s.b }

func (s Secret) Empty() bool { return len(s.b) == 0 }

func (Secret) LogValue() slog.Value { return slog.StringValue("[REDACTED]") }

func (Secret) GoString() string { return "secretbox.Secret{[REDACTED]}" }

func (Secret) Format(f fmt.State, _ rune) { _, _ = f.Write([]byte("[REDACTED]")) }
