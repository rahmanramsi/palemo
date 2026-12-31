package server

import (
	"bufio"
	"log/slog"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/authz"
)

const specFile = "../../openapi.yaml"

type specOp struct {
	id              string
	pattern         string
	success         []int
	idempotencyKey  bool
	ifMatch         bool
	ifMatchOptional bool
	hasBody         bool
}

var (
	rePath     = regexp.MustCompile(`^  (/\S*):$`)
	reServer   = regexp.MustCompile(`^      - url: (\S+)$`)
	reMethod   = regexp.MustCompile(`^    (get|put|post|patch|delete|head|options|trace):$`)
	reOpID     = regexp.MustCompile(`^      operationId: (\w+)$`)
	reAnyOpID  = regexp.MustCompile(`^\s+operationId:`)
	reTopLevel = regexp.MustCompile(`^\S`)
	reSuccess  = regexp.MustCompile(`^        "([23]\d\d)":`)
)

func (op *specOp) read(line string) {
	switch line {
	case `        - $ref: "#/components/parameters/IdempotencyKey"`:
		op.idempotencyKey = true
	case `        - $ref: "#/components/parameters/IfMatch"`:
		op.ifMatch = true
	case `        - $ref: "#/components/parameters/IfMatchOptional"`:
		op.ifMatchOptional = true
	case "      requestBody:":
		op.hasBody = true
	}
	if m := reSuccess.FindStringSubmatch(line); m != nil {
		status, _ := strconv.Atoi(m[1])
		op.success = append(op.success, status)
	}
}

func loadSpecOps(t *testing.T) []specOp {
	t.Helper()
	f, err := os.Open(specFile)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()

	var (
		ops                  []specOp
		inPaths, inServers   bool
		path, server, method string
		total                int
	)
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 64<<10), 1<<20)
	for sc.Scan() {
		line := sc.Text()
		if reAnyOpID.MatchString(line) {
			total++
		}
		if reTopLevel.MatchString(line) {
			inPaths = line == "paths:"
			continue
		}
		if !inPaths {
			continue
		}
		switch {
		case rePath.MatchString(line):
			path, server, method, inServers = rePath.FindStringSubmatch(line)[1], APIBasePath, "", false
		case line == "    servers:":
			inServers = true
		case inServers && reServer.MatchString(line):
			server = strings.TrimSuffix(reServer.FindStringSubmatch(line)[1], "/")
			inServers = false
		case reMethod.MatchString(line):
			method, inServers = strings.ToUpper(reMethod.FindStringSubmatch(line)[1]), false
		case reOpID.MatchString(line) && method != "":
			ops = append(ops, specOp{id: reOpID.FindStringSubmatch(line)[1], pattern: method + " " + server + path})
			method = ""
		case len(ops) > 0:
			ops[len(ops)-1].read(line)
		}
	}
	if err := sc.Err(); err != nil {
		t.Fatal(err)
	}
	if len(ops) == 0 || len(ops) != total {
		t.Fatalf("parsed %d operations but openapi.yaml has %d operationId lines; parser out of sync with the file layout", len(ops), total)
	}
	return ops
}

type fullAPI struct{ gen.StrictServerInterface }

func TestRoutesMatchOpenAPI(t *testing.T) {
	spec := map[string]string{}
	for _, op := range loadSpecOps(t) {
		if prev, dup := spec[op.pattern]; dup {
			t.Fatalf("duplicate spec route %s (%s, %s)", op.pattern, prev, op.id)
		}
		spec[op.pattern] = op.id
	}
	registered := newRouter(Options{API: fullAPI{}}, slog.New(slog.DiscardHandler)).Patterns()
	seen := map[string]bool{}
	for _, p := range registered {
		if seen[p] {
			t.Errorf("route %s registered twice", p)
		}
		seen[p] = true
		if _, ok := spec[p]; !ok {
			t.Errorf("route %s is registered but not in openapi.yaml", p)
		}
	}
	for _, p := range slices.Sorted(maps.Keys(spec)) {
		if !seen[p] {
			t.Errorf("openapi.yaml operation %s (%s) has no registered route", spec[p], p)
		}
	}
}

func TestUnimplementedOperationsList(t *testing.T) {
	ops := loadSpecOps(t)
	fallback := map[string]bool{}
	for _, id := range handlers.UnimplementedOperations() {
		fallback[id] = true
	}

	files, err := filepath.Glob("testdata/unimplemented-operations*.txt")
	if err != nil || len(files) == 0 {
		t.Fatalf("no testdata/unimplemented-operations*.txt (%v)", err)
	}
	listed := map[string]bool{}
	for _, file := range files {
		raw, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		for _, l := range strings.Split(string(raw), "\n") {
			if l = strings.TrimSpace(l); l != "" && !strings.HasPrefix(l, "#") {
				if listed[l] {
					t.Errorf("%s is listed twice in testdata/unimplemented-operations*.txt", l)
				}
				listed[l] = true
			}
		}
	}

	known := map[string]bool{}
	for _, op := range ops {
		known[op.id] = true
		switch {
		case !fallback[op.id] && listed[op.id]:
			t.Errorf("%s is implemented but listed as unimplemented", op.id)
		case fallback[op.id] && !listed[op.id]:
			t.Errorf("%s (%s) answers 501 but is not listed in testdata/unimplemented-operations*.txt", op.id, op.pattern)
		}
	}
	for id := range listed {
		if !known[id] {
			t.Errorf("testdata/unimplemented-operations*.txt lists %s, which is not in openapi.yaml", id)
		}
	}
}

func TestEveryOperationHasPolicy(t *testing.T) {
	spec := map[string]string{}
	for _, op := range loadSpecOps(t) {
		if !strings.Contains(op.pattern, " "+APIBasePath+"/") {
			continue
		}
		spec[op.id] = op.pattern
		p, ok := authz.Policies[op.id]
		if !ok {
			t.Errorf("operation %s (%s) has no authz policy", op.id, op.pattern)
			continue
		}
		method, path, _ := strings.Cut(p.Pattern, " ")
		if got := method + " " + APIBasePath + path; got != op.pattern {
			t.Errorf("policy %s pattern %q, spec %q", op.id, got, op.pattern)
		}
	}
	for id := range authz.Policies {
		if _, ok := spec[id]; !ok {
			t.Errorf("policy %s has no operation in openapi.yaml", id)
		}
	}
	if err := checkPolicies(newRouter(Options{API: fullAPI{}}, slog.New(slog.DiscardHandler)).Patterns()); err != nil {
		t.Error(err)
	}
}
