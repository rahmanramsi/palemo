package main

import (
	"bufio"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

const (
	migrationsFolder = "migrations"
	releasedFile     = "migrations.sha256"
	exceptionsFile   = "migration-exceptions.json"
	baselineSuffix   = "_baseline"
	shortestReason   = 20
)

var fileName = regexp.MustCompile(`^(\d{6})_([a-z0-9_]+)\.(up|down)\.sql$`)

type exception struct {
	File     string `json:"file"`
	Rule     rule   `json:"rule"`
	Contains string `json:"contains"`
	Reason   string `json:"reason"`
}

func main() {
	dir := flag.String("dir", "db", "folder with migrations/, "+releasedFile+" and "+exceptionsFile)
	release := flag.Bool("release", false, "record the SHA-256 of new migrations after a clean lint")
	base := flag.String("base", "", "folder with the migrations of the base branch; every file there must still exist unchanged")
	flag.Parse()
	if err := run(*dir, *base, *release, os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, "migrationlint:", err)
		if errors.Is(err, errFindings) {
			os.Exit(1)
		}
		os.Exit(2)
	}
}

var errFindings = errors.New("migrations break the rules in docs/how-to/write-migration.md")

func run(dir, base string, release bool, out io.Writer) error {
	files, err := readFolder(filepath.Join(dir, migrationsFolder))
	if err != nil {
		return err
	}
	released, err := readReleased(filepath.Join(dir, releasedFile))
	if err != nil {
		return err
	}
	exceptions, err := readExceptions(filepath.Join(dir, exceptionsFile))
	if err != nil {
		return err
	}
	findings := lint(files, released, exceptions)
	if base != "" {
		baseFiles, err := readFolder(base)
		if err != nil {
			return err
		}
		findings = append(findings, compareWithBase(files, baseFiles)...)
	}
	for _, f := range findings {
		fmt.Fprintln(out, f)
	}
	if len(findings) > 0 {
		return fmt.Errorf("%d finding(s): %w", len(findings), errFindings)
	}
	unreleased := 0
	for file, sql := range files {
		if released[file] == "" {
			unreleased++
			released[file] = checksum(sql)
		}
	}
	if release && unreleased > 0 {
		if err := writeReleased(filepath.Join(dir, releasedFile), released); err != nil {
			return err
		}
		fmt.Fprintf(out, "migrationlint: ok, %d files, %d newly recorded in %s\n", len(files), unreleased, releasedFile)
		return nil
	}
	fmt.Fprintf(out, "migrationlint: ok, %d files, %d not recorded in %s yet\n", len(files), unreleased, releasedFile)
	return nil
}

func readFolder(dir string) (map[string]string, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	files := map[string]string{}
	for _, e := range entries {
		b, err := os.ReadFile(filepath.Join(dir, e.Name())) //nolint:gosec
		if err != nil {
			return nil, err
		}
		files[e.Name()] = string(b)
	}
	if len(files) == 0 {
		return nil, fmt.Errorf("no migrations in %s", dir)
	}
	return files, nil
}

func readReleased(path string) (map[string]string, error) {
	b, err := os.ReadFile(path) //nolint:gosec
	if err != nil {
		return nil, err
	}
	released := map[string]string{}
	lines := bufio.NewScanner(bytes.NewReader(b))
	for lines.Scan() {
		fields := strings.Fields(lines.Text())
		if len(fields) != 2 || len(fields[0]) != sha256.Size*2 || released[fields[1]] != "" {
			return nil, fmt.Errorf("%s: bad or repeated line %q", path, lines.Text())
		}
		released[fields[1]] = fields[0]
	}
	return released, lines.Err()
}

func writeReleased(path string, released map[string]string) error {
	var b strings.Builder
	for _, file := range slices.Sorted(maps.Keys(released)) {
		fmt.Fprintf(&b, "%s  %s\n", released[file], file)
	}
	return os.WriteFile(path, []byte(b.String()), 0o644) //nolint:gosec
}

func readExceptions(path string) ([]exception, error) {
	b, err := os.ReadFile(path) //nolint:gosec
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	decoder := json.NewDecoder(bytes.NewReader(b))
	decoder.DisallowUnknownFields()
	var out []exception
	if err := decoder.Decode(&out); err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	return out, nil
}

func checksum(sql string) string {
	sum := sha256.Sum256([]byte(sql))
	return hex.EncodeToString(sum[:])
}

func baselineNumber(names []string) string {
	for _, file := range names {
		if m := fileName.FindStringSubmatch(file); m != nil {
			if strings.HasSuffix("_"+m[2], baselineSuffix) {
				return m[1]
			}
			return ""
		}
	}
	return ""
}

func lint(files, released map[string]string, exceptions []exception) []finding {
	names := slices.Sorted(maps.Keys(files))
	findings := checkFiles(names, released)
	for _, file := range slices.Sorted(maps.Keys(released)) {
		sql, exists := files[file]
		switch {
		case !exists:
			findings = append(findings, finding{file, ruleReleased, "a released migration is missing"})
		case checksum(sql) != released[file]:
			findings = append(findings, finding{file, ruleReleased, "a released migration changed; add a new migration instead"})
		}
	}
	baseline := baselineNumber(names)
	created := map[string][]string{}
	var parsed []migration
	for _, file := range names {
		m := fileName.FindStringSubmatch(file)
		if m == nil {
			continue
		}
		sql := files[file]
		if strings.Contains(strings.ToLower(sql), "auth_dev_login") {
			findings = append(findings, finding{file, ruleDevLogin, "dev login belongs to internal/auth/devlogindb, never to a migration"})
		}
		if m[1] == baseline {
			continue
		}
		p := migration{file: file, number: m[1], up: m[3] == "up", sql: sql, statements: statements(sql)}
		if p.up {
			created[p.number] = tablesCreatedBy(p.statements)
		}
		parsed = append(parsed, p)
	}
	for _, p := range parsed {
		findings = append(findings, checkContent(p, created[p.number])...)
	}
	return applyExceptions(findings, exceptions)
}

func checkFiles(names []string, released map[string]string) []finding {
	var findings []finding
	titles := map[string]string{}
	directions := map[string]int{}
	newestReleased := ""
	for file := range released {
		if m := fileName.FindStringSubmatch(file); m != nil {
			newestReleased = max(newestReleased, m[1])
		}
	}
	for _, file := range names {
		m := fileName.FindStringSubmatch(file)
		if m == nil {
			findings = append(findings, finding{file, ruleFiles, "the name must be NNNNNN_name.up.sql or NNNNNN_name.down.sql"})
			continue
		}
		if title, seen := titles[m[1]]; seen && title != m[2] {
			findings = append(findings, finding{file, ruleFiles, "number " + m[1] + " is already used by " + title})
		}
		titles[m[1]] = m[2]
		directions[m[1]+"_"+m[2]]++
		if released[file] == "" && m[1] <= newestReleased {
			findings = append(findings, finding{file, ruleFiles, "a new migration needs a number above " + newestReleased})
		}
	}
	for _, pair := range slices.Sorted(maps.Keys(directions)) {
		if directions[pair] != 2 {
			findings = append(findings, finding{pair, ruleFiles, "needs both an up and a down file"})
		}
	}
	return findings
}

func applyExceptions(findings []finding, exceptions []exception) []finding {
	used := make([]bool, len(exceptions))
	kept := slices.DeleteFunc(findings, func(f finding) bool {
		if !slices.Contains(excusableRules, f.rule) {
			return false
		}
		for i, e := range exceptions {
			if e.File == f.file && e.Rule == f.rule && e.Contains != "" && strings.Contains(f.message, e.Contains) {
				used[i] = true
				return true
			}
		}
		return false
	})
	for i, e := range exceptions {
		switch {
		case !slices.Contains(excusableRules, e.Rule):
			kept = append(kept, finding{e.File, ruleException, fmt.Sprintf("rule %q has no exceptions", e.Rule)})
		case len(strings.TrimSpace(e.Reason)) < shortestReason:
			kept = append(kept, finding{e.File, ruleException, "the exception needs a reason"})
		case !used[i]:
			kept = append(kept, finding{e.File, ruleException, fmt.Sprintf("the exception for %q %q matches nothing; remove it", e.Rule, e.Contains)})
		}
	}
	return kept
}

func compareWithBase(files, base map[string]string) []finding {
	baseline := baselineNumber(slices.Sorted(maps.Keys(files)))
	baseHasSameBaseline := baselineNumber(slices.Sorted(maps.Keys(base))) == baseline
	var findings []finding
	for _, file := range slices.Sorted(maps.Keys(base)) {
		m := fileName.FindStringSubmatch(file)
		replacedByBaseline := !baseHasSameBaseline && m != nil && m[1] <= baseline
		if replacedByBaseline {
			continue
		}
		sql, exists := files[file]
		switch {
		case !exists:
			findings = append(findings, finding{file, ruleReleased, "the base branch has this migration; do not remove or rename it"})
		case sql != base[file]:
			findings = append(findings, finding{file, ruleReleased, "the base branch has this migration; add a new migration instead of changing it"})
		}
	}
	return findings
}
