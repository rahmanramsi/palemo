package secretbox

import (
	"bytes"
	"encoding/base64"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"testing"
)

func mk(b byte) string { return base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{b}, KeySize)) }

func TestSealOpenAADAndRotation(t *testing.T) {
	old, err := ParseKeyring("k1:" + mk(1))
	if err != nil {
		t.Fatal(err)
	}
	plain := []byte("super-secret-client-value")
	v, err := old.Seal("client_secret", plain)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(v, "v1:k1:") || strings.Contains(v, string(plain)) || !IsSealed(v) {
		t.Fatalf("unexpected sealed format")
	}
	got, err := old.Open("client_secret", v)
	if err != nil || string(got.Bytes()) != string(plain) {
		t.Fatalf("roundtrip failed: %v", err)
	}
	// Ciphertext moved to another key name fails (AAD = name).
	if _, err := old.Open("api_token", v); !errors.Is(err, ErrDecrypt) {
		t.Fatalf("AAD swap: want ErrDecrypt, got %v", err)
	}
	// Tampering fails.
	tampered := v[:len(v)-2] + map[bool]string{true: "AA", false: "BB"}[!strings.HasSuffix(v, "AA")]
	if _, err := old.Open("client_secret", tampered); err == nil {
		t.Fatal("tampered value opened")
	}
	// Rotation: new primary encrypts, the old key still decrypts.
	both, err := ParseKeyring("k2:" + mk(2) + ",k1:" + mk(1))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := both.Open("client_secret", v); err != nil {
		t.Fatalf("old value with rotated keyring: %v", err)
	}
	v2, _ := both.Seal("client_secret", plain)
	if id, _ := KeyID(v2); id != "k2" {
		t.Fatalf("primary key id = %q", id)
	}
	if _, err := old.Open("client_secret", v2); !errors.Is(err, ErrUnknownKey) {
		t.Fatalf("unknown key id: got %v", err)
	}
	var none *Keyring
	if _, err := none.Seal("x", plain); !errors.Is(err, ErrNoKeys) {
		t.Fatalf("nil keyring: %v", err)
	}
}

func TestParseKeyringErrorsHideKeyMaterial(t *testing.T) {
	for _, in := range []string{"k1", "bad id:" + mk(1), "k1:" + base64.StdEncoding.EncodeToString([]byte("short")), "k1:" + mk(1) + ",k1:" + mk(2)} {
		_, err := ParseKeyring(in)
		if err == nil {
			t.Fatalf("%q accepted", in)
		}
		if strings.Contains(err.Error(), mk(1)) || strings.Contains(err.Error(), mk(2)) {
			t.Fatal("error leaks key material")
		}
	}
}

func TestSecretNeverPrints(t *testing.T) {
	s := NewSecret([]byte("plaintext-value-123"))
	for _, f := range []string{"%v", "%s", "%+v", "%#v", "%q", "%x"} {
		if out := fmt.Sprintf(f, s); strings.Contains(out, "plaintext") || strings.Contains(out, "706c61") {
			t.Fatalf("%s printed the secret: %s", f, out)
		}
	}
	var buf bytes.Buffer
	slog.New(slog.NewJSONHandler(&buf, nil)).Info("x", slog.Any("s", s), "s2", s)
	if strings.Contains(buf.String(), "plaintext") || !strings.Contains(buf.String(), "[REDACTED]") {
		t.Fatalf("slog output: %s", buf.String())
	}
}
