// Package secretbox encrypts instance secrets at rest (ECOPA.md §9):
// AES-256-GCM with a random 12-byte nonce per encryption and the key NAME as
// additional authenticated data, so a ciphertext moved to another key name
// fails to decrypt.
//
// Stored format: "v1:<key_id>:<base64url(nonce‖ciphertext‖tag)>" (no padding).
//
// The master keys come from PALEMO_SECRET_KEYS="<key_id>:<base64 32 bytes>[,…]"
// (config.Config.SecretKeys): the first key encrypts, every key decrypts
// (rotation: add a new first key, re-encrypt with `ecopa rotate-secrets`,
// then drop the old key).
//
// Decrypted values are Secret: no String/MarshalJSON, and LogValue returns
// "[REDACTED]".
package secretbox

import (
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

// Version is the format prefix of sealed values.
const Version = "v1"

// KeySize is the master key length (AES-256).
const KeySize = 32

var keyIDRe = regexp.MustCompile(`^[A-Za-z0-9_-]{1,32}$`)

// ErrNoKeys means no keyring is configured (PALEMO_SECRET_KEYS empty).
var ErrNoKeys = errors.New("secretbox: no secret keys configured (PALEMO_SECRET_KEYS)")

// ErrDecrypt covers a wrong key, wrong name (AAD), tampered or malformed value. The
// error never contains the value.
var ErrDecrypt = errors.New("secretbox: cannot decrypt value")

// ErrUnknownKey means the value was sealed with a key id that is not configured.
var ErrUnknownKey = errors.New("secretbox: value sealed with an unknown key id")

type key struct {
	id   string
	aead cipher.AEAD
}

// Keyring holds the master keys; the first one encrypts. Safe for
// concurrent use. A nil *Keyring has no keys (every operation → ErrNoKeys).
type Keyring struct {
	keys []key
}

// ParseKeyring parses "<key_id>:<base64 32 bytes>[,…]". Standard or URL
// base64, padded or not. Empty input returns (nil, nil): no keyring.
// Errors never include key material.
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
		kr.keys = append(kr.keys, key{id: id, aead: aead})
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

// IDs returns the configured key ids, primary first.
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

// PrimaryID is the id of the encrypting key ("" without keys).
func (k *Keyring) PrimaryID() string {
	if k == nil || len(k.keys) == 0 {
		return ""
	}
	return k.keys[0].id
}

// Seal encrypts plaintext for the key name (AAD) with the primary key.
func (k *Keyring) Seal(name string, plaintext []byte) (string, error) {
	if k == nil || len(k.keys) == 0 {
		return "", ErrNoKeys
	}
	p := k.keys[0]
	nonce := make([]byte, p.aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", fmt.Errorf("secretbox: nonce: %w", err)
	}
	out := p.aead.Seal(nonce, nonce, plaintext, []byte(name))
	return Version + ":" + p.id + ":" + base64.RawURLEncoding.EncodeToString(out), nil
}

// IsSealed reports whether value has the sealed format (any key id).
func IsSealed(value string) bool {
	_, _, _, ok := split(value)
	return ok
}

// KeyID returns the key id a sealed value was encrypted with.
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

// Open decrypts a sealed value stored under name.
func (k *Keyring) Open(name, value string) (Secret, error) {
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
	pt, err := aead.Open(nil, raw[:ns], raw[ns:], []byte(name))
	if err != nil {
		return Secret{}, ErrDecrypt
	}
	return Secret{b: pt}, nil
}

// Secret is a decrypted value. It deliberately has no String or
// MarshalJSON method; logging it through slog prints "[REDACTED]".
type Secret struct{ b []byte }

// NewSecret wraps plaintext (e.g. a value read from stdin by the CLI).
func NewSecret(b []byte) Secret { return Secret{b: b} }

// Bytes returns the plaintext. Do not log or return it in API responses.
func (s Secret) Bytes() []byte { return s.b }

// Empty reports whether the secret has no bytes.
func (s Secret) Empty() bool { return len(s.b) == 0 }

// LogValue implements slog.LogValuer.
func (Secret) LogValue() slog.Value { return slog.StringValue("[REDACTED]") }

// GoString keeps %#v from printing the bytes.
func (Secret) GoString() string { return "secretbox.Secret{[REDACTED]}" }

// Format keeps every fmt verb from printing the bytes.
func (Secret) Format(f fmt.State, _ rune) { _, _ = f.Write([]byte("[REDACTED]")) }
