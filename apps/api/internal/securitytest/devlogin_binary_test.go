package securitytest

import (
	"bytes"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"testing"
)

var devLoginOnlySQLCQueryName = []byte("GlobalFindActiveUserByEmailForDevLogin")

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
	symbolsAndBytesOfBuiltBinary := func(tags string) []byte {
		out := filepath.Join(t.TempDir(), "api")
		args := []string{"build", "-trimpath", "-o", out}
		if tags != "" {
			args = append(args, "-tags", tags)
		}
		build := exec.CommandContext(t.Context(), goBin, append(args, "./cmd/api")...) //nolint:gosec
		build.Dir = root
		if b, err := build.CombinedOutput(); err != nil {
			t.Fatalf("go build (tags %q): %v\n%s", tags, err, b)
		}
		nm := exec.CommandContext(t.Context(), goBin, "tool", "nm", out) //nolint:gosec
		b, err := nm.Output()
		if err != nil {
			t.Fatalf("go tool nm: %v", err)
		}
		raw, err := os.ReadFile(out) //nolint:gosec
		if err != nil {
			t.Fatal(err)
		}
		return append(b, raw...)
	}
	prod, dev := symbolsAndBytesOfBuiltBinary(""), symbolsAndBytesOfBuiltBinary("devlogin")
	if bytes.Contains(prod, devLoginOnlySQLCQueryName) {
		t.Errorf("production binary contains %s (dev login code linked in)", devLoginOnlySQLCQueryName)
	}
	if !bytes.Contains(dev, devLoginOnlySQLCQueryName) {
		t.Errorf("control: tagged binary lacks %s (check is stale)", devLoginOnlySQLCQueryName)
	}
}
