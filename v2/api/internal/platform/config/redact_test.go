package config_test

import (
	"bytes"
	"log/slog"
	"strings"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/platform/config"
	"github.com/palemo/palemo/v2/api/internal/platform/logx"
)

func TestDatabaseURLPasswordNeverReachesLogsFromUserinfoOrQuery(t *testing.T) {
	t.Parallel()
	const secret = "s3cr%3Et-pw"
	urls := []string{
		"postgres://app:" + secret + "@db:5432/palemo?sslmode=disable",
		"postgres://app@db:5432/palemo?password=" + secret,
		"postgres://app@db:5432/palemo?sslmode=require&PassWord=" + secret + "&sslpassword=" + secret,
		"postgresql://app:" + secret + "@db/palemo?password=" + secret + "#" + secret,
		"postgres://app:%zz" + secret + "@db/palemo",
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

	parseableURLsAsLoggedAtStartup := urls[:4]
	for _, raw := range parseableURLsAsLoggedAtStartup {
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

func objectStoreEnv(over map[string]string) func(string) string {
	m := map[string]string{
		"PALEMO_OBJECT_STORE_ENDPOINT":   "http://127.0.0.1:58333",
		"PALEMO_OBJECT_STORE_BUCKET":     "palemo-knowledge",
		"PALEMO_OBJECT_STORE_ACCESS_KEY": "AKIDEXAMPLEKEY",
		"PALEMO_OBJECT_STORE_SECRET_KEY": "s3cr-object-store-secret",
	}
	for k, v := range over {
		m[k] = v
	}
	return func(k string) string { return m[k] }
}

func TestObjectStoreSecretNeverReachesLogs(t *testing.T) {
	t.Parallel()
	oc, err := config.LoadObjectStore(objectStoreEnv(nil), config.EnvDevelopment)
	if err != nil {
		t.Fatal(err)
	}
	if oc.Endpoint != "127.0.0.1:58333" || oc.Secure || oc.Region != "us-east-1" || !oc.CreateBucket || !oc.OrphanCleanup || oc.Prefix != "" {
		t.Fatalf("defaults: %+v", oc)
	}
	cfg := &config.Config{Env: config.EnvDevelopment, ObjectStore: oc}
	var buf bytes.Buffer
	logx.New(&buf, slog.LevelInfo).Info("start", slog.Any("config", cfg))
	if strings.Contains(buf.String(), "s3cr") || strings.Contains(buf.String(), "AKIDEXAMPLEKEY") ||
		!strings.Contains(buf.String(), "palemo-knowledge") {
		t.Errorf("logged object store config: %s", buf.String())
	}
}

func TestObjectStoreConfigValidation(t *testing.T) {
	t.Parallel()
	for name, tc := range map[string]struct {
		env  config.Env
		over map[string]string
	}{
		"missing endpoint":       {config.EnvDevelopment, map[string]string{"PALEMO_OBJECT_STORE_ENDPOINT": ""}},
		"http in production":     {config.EnvProduction, nil},
		"endpoint with path":     {config.EnvDevelopment, map[string]string{"PALEMO_OBJECT_STORE_ENDPOINT": "http://h:1/x"}},
		"endpoint with userinfo": {config.EnvDevelopment, map[string]string{"PALEMO_OBJECT_STORE_ENDPOINT": "http://u:p@h:1"}},
		"bad bucket":             {config.EnvDevelopment, map[string]string{"PALEMO_OBJECT_STORE_BUCKET": "Bad_Bucket"}},
		"missing secret":         {config.EnvDevelopment, map[string]string{"PALEMO_OBJECT_STORE_SECRET_KEY": ""}},
		"short secret":           {config.EnvDevelopment, map[string]string{"PALEMO_OBJECT_STORE_SECRET_KEY": "short"}},
		"bad prefix":             {config.EnvDevelopment, map[string]string{"PALEMO_OBJECT_STORE_PREFIX": "../x"}},
		"bad flag":               {config.EnvDevelopment, map[string]string{"PALEMO_OBJECT_STORE_CREATE_BUCKET": "maybe"}},
		"dev access key in production": {config.EnvProduction, map[string]string{"PALEMO_OBJECT_STORE_ENDPOINT": "https://s3.example.com",
			"PALEMO_OBJECT_STORE_ACCESS_KEY": "palemo_s3_dev"}},
		"dev secret in production": {config.EnvProduction, map[string]string{"PALEMO_OBJECT_STORE_ENDPOINT": "https://s3.example.com",
			"PALEMO_OBJECT_STORE_SECRET_KEY": "palemo_s3_dev_secret"}},
		"example secret in production": {config.EnvProduction, map[string]string{"PALEMO_OBJECT_STORE_ENDPOINT": "https://s3.example.com",
			"PALEMO_OBJECT_STORE_SECRET_KEY": "change-me-dev-only"}},
		"short secret in production": {config.EnvProduction, map[string]string{"PALEMO_OBJECT_STORE_ENDPOINT": "https://s3.example.com",
			"PALEMO_OBJECT_STORE_SECRET_KEY": "s3cr-only-nineteen1"}},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := config.LoadObjectStore(objectStoreEnv(tc.over), tc.env)
			if err == nil {
				t.Fatal("accepted")
			}
			if strings.Contains(err.Error(), "s3cr") {
				t.Fatalf("error echoes the secret: %v", err)
			}
		})
	}
	c, err := config.LoadObjectStore(objectStoreEnv(map[string]string{"PALEMO_OBJECT_STORE_ENDPOINT": "https://S3.Example.com",
		"PALEMO_OBJECT_STORE_PREFIX": "copy/a1", "PALEMO_OBJECT_STORE_ORPHAN_CLEANUP": "off"}), config.EnvProduction)
	if err != nil || !c.Secure || c.Endpoint != "s3.example.com" || c.Prefix != "copy/a1/" || c.OrphanCleanup {
		t.Fatalf("https production: %+v %v", c, err)
	}
}
