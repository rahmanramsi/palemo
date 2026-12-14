package config_test

import (
	"bytes"
	"log/slog"
	"strings"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/platform/config"
	"github.com/palemo/palemo/v2/api/internal/platform/logx"
)

// TestDatabaseURLPasswordRedacted: the DATABASE_URL password never reaches
// logs, whether it is in the userinfo or a query parameter.
func TestDatabaseURLPasswordRedacted(t *testing.T) {
	t.Parallel()
	const secret = "s3cr%3Et-pw"
	urls := []string{
		"postgres://app:" + secret + "@db:5432/palemo?sslmode=disable",
		"postgres://app@db:5432/palemo?password=" + secret,
		"postgres://app@db:5432/palemo?sslmode=require&PassWord=" + secret + "&sslpassword=" + secret,
		"postgresql://app:" + secret + "@db/palemo?password=" + secret + "#" + secret,
		"postgres://app:%zz" + secret + "@db/palemo", // unparsable escape
		"postgres://app@db/palemo?password=%zz" + secret,
	}
	for _, raw := range urls {
		got := config.RedactDatabaseURL(raw)
		if strings.Contains(got, "s3cr") {
			t.Errorf("RedactDatabaseURL(%q) = %q leaks the password", raw, got)
		}
	}
	if got := config.RedactDatabaseURL("postgres://app@db:5432/palemo?sslmode=disable"); got != "postgres://app@db:5432/palemo?sslmode=disable" {
		t.Errorf("URL without password changed: %q", got)
	}

	// End to end: the config as logged at startup.
	for _, raw := range urls[:4] {
		cfg, err := config.Load(func(k string) string {
			return map[string]string{"APP_ENV": "test", "DATABASE_URL": raw}[k]
		})
		if err != nil {
			t.Fatalf("Load(%q): %v", raw, err)
		}
		var buf bytes.Buffer
		logx.New(&buf, slog.LevelInfo).Info("start", slog.Any("config", cfg))
		if strings.Contains(buf.String(), "s3cr") {
			t.Errorf("logged config leaks the password: %s", buf.String())
		}
	}
}
