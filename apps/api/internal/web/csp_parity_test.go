package web

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

var (
	viteProductionCspBlock = regexp.MustCompile(`(?s)const productionCsp = \[(.*?)\]\.join\("; "\);`)
	viteQuotedDirective    = regexp.MustCompile(`"([^"]+)"`)
)

func TestSPAPolicyMatchesViteProductionCsp(t *testing.T) {
	config, err := os.ReadFile(filepath.Join("..", "..", "..", "web", "vite.config.ts"))
	if err != nil {
		t.Fatalf("read apps/web/vite.config.ts: %v", err)
	}
	block := viteProductionCspBlock.FindSubmatch(config)
	if block == nil {
		t.Fatal("apps/web/vite.config.ts has no `const productionCsp = [...].join(\"; \");`")
	}
	var directives []string
	for _, m := range viteQuotedDirective.FindAllSubmatch(block[1], -1) {
		directives = append(directives, string(m[1]))
	}
	if vite, api := strings.Join(directives, "; "), buildCSP(nil); vite != api {
		t.Errorf("vite productionCsp and API buildCSP differ:\nvite: %s\napi:  %s", vite, api)
	}
}

func TestSPAPolicyAllowsOnlyWhatTheAppUses(t *testing.T) {
	policy := buildCSP([]string{"'sha256-abc'"})
	for _, want := range []string{"default-src 'self'", "script-src 'self' 'sha256-abc'", "img-src 'self';", "worker-src 'self'",
		"object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'"} {
		if !strings.Contains(policy, want) {
			t.Errorf("policy lacks %q: %s", want, policy)
		}
	}
	for _, banned := range []string{"unsafe-inline", "unsafe-eval", "data:", "blob:", "*"} {
		if strings.Contains(policy, banned) {
			t.Errorf("policy allows %q: %s", banned, policy)
		}
	}
}
