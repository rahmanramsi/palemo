package config_test

import (
	"encoding/base64"
	"maps"
	"strings"
	"testing"

	"github.com/palemo/palemo/api/internal/platform/config"
)

func TestProductionRefusesMissingOrGuessableSettings(t *testing.T) {
	t.Parallel()
	key := func(b string) string { return "k1:" + base64.StdEncoding.EncodeToString([]byte(b)) }
	good := map[string]string{"APP_ENV": "production", "DATABASE_URL": "postgres://app@db/palemo",
		"PALEMO_PUBLIC_ORIGIN": "https://palemo.example", "PALEMO_SECRET_KEYS": key("0123456789abcdef0123456789abcdef"),
		"TRUSTED_PROXY_CIDRS": "10.0.0.0/8"}
	load := func(change map[string]string) error {
		env := maps.Clone(good)
		maps.Copy(env, change)
		_, err := config.Load(func(k string) string { return env[k] })
		return err
	}
	if err := load(nil); err != nil {
		t.Fatalf("complete production settings: %v", err)
	}
	for _, c := range []struct{ name, value string }{
		{"PALEMO_PUBLIC_ORIGIN", ""}, {"PALEMO_PUBLIC_ORIGIN", "http://palemo.example"}, {"PALEMO_SECRET_KEYS", ""},
		{"PALEMO_SECRET_KEYS", key(strings.Repeat("\x00", 32))}, {"PALEMO_SECRET_KEYS", key(strings.Repeat("a", 32))},
		{"TRUSTED_PROXY_CIDRS", "0.0.0.0/0"}, {"TRUSTED_PROXY_CIDRS", "10.0.0.1,::/0"},
	} {
		if err := load(map[string]string{c.name: c.value}); err == nil || !strings.Contains(err.Error(), c.name) {
			t.Errorf("%s=%q: error %v, want one that names it", c.name, c.value, err)
		}
	}
	for _, env := range []string{"development", "test"} {
		if err := load(map[string]string{"APP_ENV": env, "PALEMO_PUBLIC_ORIGIN": "", "PALEMO_SECRET_KEYS": ""}); err != nil {
			t.Errorf("%s without them: %v", env, err)
		}
	}
}
