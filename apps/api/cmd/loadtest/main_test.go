package main

import (
	"os/exec"
	"strings"
	"testing"
)

func TestStaticRefusesProduction(t *testing.T) {
	t.Setenv("APP_ENV", "production")
	for _, command := range []string{"env", "data", "budgets", "run", "report"} {
		if err := run(t.Context(), []string{command}); err == nil || !strings.Contains(err.Error(), "production") {
			t.Errorf("%s: %v", command, err)
		}
	}
}

func TestStaticStaysOutOfTheProductionBinary(t *testing.T) {
	out, err := exec.CommandContext(t.Context(), "go", "list", "-deps", "../api").Output()
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(out), "/internal/loadtest") {
		t.Error("cmd/api links the load test packages")
	}
}
