package securitytest

import (
	"bytes"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"testing"

	"github.com/palemo/palemo/api/internal/auth/devlogindb"
)

var devLoginOnlySQLCQueryName = []byte("GlobalFindActiveUserByEmailForDevLogin")

func TestProductionBinaryHasNoDevLogin(t *testing.T) {
	if testing.Short() {
		t.Skip("builds cmd/api twice and the dev seed once")
	}
	t.Parallel()
	_, self, _, _ := runtime.Caller(0)
	root := filepath.Join(filepath.Dir(self), "..", "..")
	goBin, err := exec.LookPath("go")
	if err != nil {
		t.Skip("go command not on PATH")
	}
	symbolsAndBytesOfBuiltBinary := func(pkg, tags string) []byte {
		out := filepath.Join(t.TempDir(), "binary")
		args := []string{"build", "-trimpath", "-o", out}
		if tags != "" {
			args = append(args, "-tags", tags)
		}
		build := exec.CommandContext(t.Context(), goBin, append(args, pkg)...) //nolint:gosec
		build.Dir = root
		if b, err := build.CombinedOutput(); err != nil {
			t.Fatalf("go build %s (tags %q): %v\n%s", pkg, tags, err, b)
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
	prod, dev := symbolsAndBytesOfBuiltBinary("./cmd/api", ""), symbolsAndBytesOfBuiltBinary("./cmd/api", "devlogin")
	seed := symbolsAndBytesOfBuiltBinary("./internal/auth/devseed", "")
	if bytes.Contains(prod, devLoginOnlySQLCQueryName) {
		t.Errorf("production binary contains %s (dev login code linked in)", devLoginOnlySQLCQueryName)
	}
	if !bytes.Contains(dev, devLoginOnlySQLCQueryName) {
		t.Errorf("control: tagged binary lacks %s (check is stale)", devLoginOnlySQLCQueryName)
	}
	installer := []byte(devlogindb.SQL)
	for name, binary := range map[string][]byte{"production": prod, "devlogin": dev} {
		if bytes.Contains(binary, installer) {
			t.Errorf("%s API binary can install the dev login function", name)
		}
	}
	if !bytes.Contains(seed, installer) {
		t.Error("control: the dev seed binary lacks the installer SQL (check is stale)")
	}
}
