package handlers

import (
	"bufio"
	"os"
	"slices"
	"strings"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
)

// TestWorkspaceTabRoutesMatchContract: the server allowlist and the
// WorkspaceTabRouteId enum in openapi.yaml list the same route ids, and every
// route's search table is documented in replaceWorkspaceTabs.
func TestWorkspaceTabRoutesMatchContract(t *testing.T) {
	t.Parallel()
	f, err := os.Open("../../../openapi.yaml")
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	var enum []string
	var spec strings.Builder
	in, inEnum := false, false
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := sc.Text()
		spec.WriteString(line + "\n")
		switch {
		case line == "    WorkspaceTabRouteId:":
			in = true
		case in && line == "      enum:":
			inEnum = true
		case inEnum && strings.HasPrefix(line, "        - "):
			enum = append(enum, strings.TrimPrefix(line, "        - "))
		case inEnum:
			in, inEnum = false, false
		}
	}
	var keys []string
	for k := range workspaceTabRoutes {
		keys = append(keys, string(k))
		if !k.Valid() {
			t.Errorf("route %s is not in the generated enum", k)
		}
		if !strings.Contains(spec.String(), "| `"+string(k)+"` ") {
			t.Errorf("route %s has no row in the replaceWorkspaceTabs table", k)
		}
	}
	slices.Sort(keys)
	slices.Sort(enum)
	if !slices.Equal(keys, enum) {
		t.Fatalf("allowlist %v\n!= contract enum %v", keys, enum)
	}
	if gen.WorkspaceTabRouteId("/login").Valid() {
		t.Fatal("/login must not be a tab route")
	}
}

// TestWorkspaceTabRecordParams: every route with path parameters names its
// record (titles), so a new route cannot silently lose its title.
func TestWorkspaceTabRecordParams(t *testing.T) {
	t.Parallel()
	for id, r := range workspaceTabRoutes {
		for _, p := range r.params {
			if _, ok := tabParamKinds[p]; !ok {
				t.Errorf("route %s: parameter %s has no record kind", id, p)
			}
		}
	}
}
