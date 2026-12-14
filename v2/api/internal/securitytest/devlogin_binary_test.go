package securitytest

import (
	"bytes"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"testing"
)

// devLoginMarker is the sqlc query used only by the dev login: its method
// symbol and its SQL text ("-- name: GlobalFindActiveUserByEmailForDevLogin")
// are linked in only when internal/auth/devlogin.go is compiled.
var devLoginMarker = []byte("GlobalFindActiveUserByEmailForDevLogin")

// The production binary (`make build`: no devlogin tag) contains no dev
// login code; the tagged binary (`make run`) does (control, proves the check
// can fail). Skipped with -short because it builds cmd/api twice.
func TestProductionBinaryHasNoDevLogin(t *testing.T) {
	if testing.Short() {
		t.Skip("builds cmd/api twice")
	}
	t.Parallel()
	_, self, _, _ := runtime.Caller(0)
	root := filepath.Join(filepath.Dir(self), "..", "..")
	goBin, err := exec.LookPath("go")
	if err != nil {
		t.Skip("go command not on PATH")
	}
	// symbols + raw bytes of the built binary.
	syms := func(tags string) []byte {
		out := filepath.Join(t.TempDir(), "api")
		args := []string{"build", "-trimpath", "-o", out}
		if tags != "" {
			args = append(args, "-tags", tags)
		}
		build := exec.CommandContext(t.Context(), goBin, append(args, "./cmd/api")...) //nolint:gosec // fixed arguments
		build.Dir = root
		if b, err := build.CombinedOutput(); err != nil {
			t.Fatalf("go build (tags %q): %v\n%s", tags, err, b)
		}
		nm := exec.CommandContext(t.Context(), goBin, "tool", "nm", out) //nolint:gosec // fixed arguments
		b, err := nm.Output()
		if err != nil {
			t.Fatalf("go tool nm: %v", err)
		}
		raw, err := os.ReadFile(out) //nolint:gosec // our temp file
		if err != nil {
			t.Fatal(err)
		}
		return append(b, raw...)
	}
	prod, dev := syms(""), syms("devlogin")
	if bytes.Contains(prod, devLoginMarker) {
		t.Errorf("production binary contains %s (dev login code linked in)", devLoginMarker)
	}
	if !bytes.Contains(dev, devLoginMarker) {
		t.Errorf("control: tagged binary lacks %s (check is stale)", devLoginMarker)
	}
}
