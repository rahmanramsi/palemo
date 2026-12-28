package main

import (
	"bytes"
	"errors"
	"fmt"
	"go/scanner"
	"go/token"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

type finding struct {
	path string
	line int
	text string
}

func (f finding) String() string {
	return fmt.Sprintf("%s:%d: comment not allowed: %s", f.path, f.line, firstLine(f.text))
}

type comment struct {
	line int
	text string
}

var (
	skippedDirs = []string{".git", ".bin", "bin", ".canvas-editor", "node_modules", "research"}

	generatedSnapshots = []string{"api-contract/openapi.baseline.yaml"}

	generatedGoHeader = regexp.MustCompile(`(?m)^// Code generated .* DO NOT EDIT\.$`)

	allowedGoDirectives = []*regexp.Regexp{
		regexp.MustCompile(`^//go:build \S.*$`),
		regexp.MustCompile(`^//go:embed \S.*$`),
		regexp.MustCompile(`^//go:generate \S.*$`),
		regexp.MustCompile(`^//nolint:[a-z0-9]+(,[a-z0-9]+)*$`),
	}

	sqlcQueryAnnotation = regexp.MustCompile(`^-- name: [A-Za-z][A-Za-z0-9]* :(one|many|exec|execrows|execresult|execlastid|copyfrom|batchexec|batchmany|batchone)$`)

	makeHelpTarget = regexp.MustCompile(`^[a-zA-Z0-9_-]+:.*## \S`)
)

func main() {
	roots := os.Args[1:]
	if len(roots) == 0 {
		roots = []string{"."}
	}
	findings, err := checkRoots(roots)
	if err != nil {
		fmt.Fprintln(os.Stderr, "commentcheck:", err)
		os.Exit(2)
	}
	for _, f := range findings {
		fmt.Println(f)
	}
	if len(findings) > 0 {
		fmt.Fprintf(os.Stderr, "commentcheck: %d comment(s) found; code must explain itself (names, types, tests)\n", len(findings))
		os.Exit(1)
	}
}

func checkRoots(roots []string) ([]finding, error) {
	var all []finding
	for _, root := range roots {
		found, err := checkRoot(root)
		if err != nil {
			return nil, err
		}
		all = append(all, found...)
	}
	return all, nil
}

func checkRoot(root string) ([]finding, error) {
	var all []finding
	fsys := os.DirFS(root)
	err := fs.WalkDir(fsys, ".", func(rel string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			if rel != "." && slices.Contains(skippedDirs, d.Name()) {
				return filepath.SkipDir
			}
			return nil
		}
		if slices.Contains(generatedSnapshots, rel) {
			return nil
		}
		check := checkerFor(rel)
		if check == nil {
			return nil
		}
		src, err := fs.ReadFile(fsys, rel)
		if err != nil {
			return err
		}
		path := filepath.Join(root, rel)
		found, err := check(path, src)
		if err != nil {
			return fmt.Errorf("%s: %w", path, err)
		}
		all = append(all, found...)
		return nil
	})
	return all, err
}

type fileChecker func(path string, src []byte) ([]finding, error)

func checkerFor(path string) fileChecker {
	base := filepath.Base(path)
	switch {
	case strings.HasSuffix(base, ".go"):
		return checkGo
	case strings.HasSuffix(base, ".sql"):
		return checkSQL
	case strings.HasSuffix(base, ".yaml"), strings.HasSuffix(base, ".yml"):
		return checkYAML
	case strings.HasSuffix(base, ".sh"):
		return checkShell
	case base == "Makefile":
		return checkMakefile
	}
	return nil
}

func reject(path string, comments []comment, allowed func(string) bool) []finding {
	var out []finding
	for _, c := range comments {
		if !allowed(c.text) {
			out = append(out, finding{path: path, line: c.line, text: c.text})
		}
	}
	return out
}

func checkGo(path string, src []byte) ([]finding, error) {
	if isGeneratedGo(src) {
		return nil, nil
	}
	fset := token.NewFileSet()
	file := fset.AddFile(path, -1, len(src))
	var scanErr error
	var s scanner.Scanner
	s.Init(file, src, func(pos token.Position, msg string) {
		scanErr = errors.Join(scanErr, fmt.Errorf("%s: %s", pos, msg))
	}, scanner.ScanComments)
	var comments []comment
	for {
		pos, tok, lit := s.Scan()
		if tok == token.EOF {
			break
		}
		if tok == token.COMMENT {
			comments = append(comments, comment{line: fset.Position(pos).Line, text: lit})
		}
	}
	if scanErr != nil {
		return nil, scanErr
	}
	return reject(path, comments, isAllowedGoDirective), nil
}

func isGeneratedGo(src []byte) bool {
	header, _, _ := bytes.Cut(src, []byte("\npackage "))
	return generatedGoHeader.Match(header)
}

func isAllowedGoDirective(text string) bool {
	for _, re := range allowedGoDirectives {
		if re.MatchString(text) {
			return true
		}
	}
	return false
}

func checkSQL(path string, src []byte) ([]finding, error) {
	comments, err := sqlComments(src)
	if err != nil {
		return nil, err
	}
	isQueryFile := strings.Contains(filepath.ToSlash(path), "db/queries/")
	return reject(path, comments, func(text string) bool {
		return isQueryFile && sqlcQueryAnnotation.MatchString(strings.TrimRight(text, " \t\r"))
	}), nil
}

func sqlComments(src []byte) ([]comment, error) {
	var out []comment
	line := 1
	for i := 0; i < len(src); {
		c := src[i]
		switch {
		case c == '\n':
			line++
			i++
		case c == '-' && i+1 < len(src) && src[i+1] == '-':
			end := indexFrom(src, i, '\n')
			out = append(out, comment{line: line, text: string(src[i:end])})
			i = end
		case c == '/' && i+1 < len(src) && src[i+1] == '*':
			start, startLine := i, line
			depth := 0
			for i < len(src) {
				switch {
				case hasPrefixAt(src, i, "/*"):
					depth++
					i += 2
				case hasPrefixAt(src, i, "*/"):
					depth--
					i += 2
				default:
					if src[i] == '\n' {
						line++
					}
					i++
				}
				if depth == 0 {
					break
				}
			}
			if depth != 0 {
				return nil, fmt.Errorf("line %d: unterminated block comment", startLine)
			}
			out = append(out, comment{line: startLine, text: string(src[start:i])})
		case c == '\'' || c == '"':
			escapes := c == '\'' && i > 0 && (src[i-1] == 'E' || src[i-1] == 'e') && (i < 2 || !isIdentByte(src[i-2]))
			next, lines, err := skipQuoted(src, i, c, escapes)
			if err != nil {
				return nil, fmt.Errorf("line %d: %w", line, err)
			}
			line += lines
			i = next
		case c == '$':
			tag, ok := dollarQuoteTag(src, i)
			if !ok {
				i++
				continue
			}
			end := bytes.Index(src[i+len(tag):], []byte(tag))
			if end < 0 {
				return nil, fmt.Errorf("line %d: unterminated dollar quote %s", line, tag)
			}
			body := src[i+len(tag) : i+len(tag)+end]
			nested, err := sqlComments(body)
			if err != nil {
				return nil, fmt.Errorf("line %d: inside %s body: %w", line, tag, err)
			}
			for _, c := range nested {
				out = append(out, comment{line: line + c.line - 1, text: c.text})
			}
			stop := i + len(tag) + end + len(tag)
			line += bytes.Count(src[i:stop], []byte("\n"))
			i = stop
		default:
			i++
		}
	}
	return out, nil
}

func skipQuoted(src []byte, i int, quote byte, backslashEscapes bool) (next, lines int, err error) {
	for j := i + 1; j < len(src); j++ {
		switch {
		case src[j] == '\n':
			lines++
		case backslashEscapes && src[j] == '\\':
			j++
		case src[j] == quote:
			if j+1 < len(src) && src[j+1] == quote {
				j++
				continue
			}
			return j + 1, lines, nil
		}
	}
	return 0, 0, fmt.Errorf("unterminated %c quote", quote)
}

func dollarQuoteTag(src []byte, i int) (string, bool) {
	if i > 0 && isIdentByte(src[i-1]) {
		return "", false
	}
	for j := i + 1; j < len(src); j++ {
		switch {
		case src[j] == '$':
			return string(src[i : j+1]), true
		case isIdentByte(src[j]) && (j > i+1 || !isDigit(src[j])):
		default:
			return "", false
		}
	}
	return "", false
}

func isDigit(c byte) bool {
	return c >= '0' && c <= '9'
}

func isIdentByte(c byte) bool {
	return c == '_' || c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9'
}

func hasPrefixAt(src []byte, i int, prefix string) bool {
	return bytes.HasPrefix(src[i:], []byte(prefix))
}

func indexFrom(src []byte, i int, c byte) int {
	if n := bytes.IndexByte(src[i:], c); n >= 0 {
		return i + n
	}
	return len(src)
}

func checkYAML(path string, src []byte) ([]finding, error) {
	return reject(path, yamlComments(src), func(string) bool { return false }), nil
}

func yamlComments(src []byte) []comment {
	var out []comment
	blockIndent := -1
	for n, raw := range lines(src) {
		indent := len(raw) - len(strings.TrimLeft(raw, " "))
		trimmed := strings.TrimSpace(raw)
		if blockIndent >= 0 {
			if trimmed == "" || indent > blockIndent {
				continue
			}
			blockIndent = -1
		}
		if text, ok := yamlLineComment(raw); ok {
			out = append(out, comment{line: n + 1, text: text})
			raw = strings.TrimRight(raw[:len(raw)-len(text)], " \t")
		}
		if opensBlockScalar(raw) {
			blockIndent = indent
		}
	}
	return out
}

func yamlLineComment(line string) (string, bool) {
	var quote byte
	for i := 0; i < len(line); i++ {
		c := line[i]
		switch {
		case quote == '\'' && c == '\'':
			if i+1 < len(line) && line[i+1] == '\'' {
				i++
				continue
			}
			quote = 0
		case quote == '"' && c == '\\':
			i++
		case quote == '"' && c == '"':
			quote = 0
		case quote != 0:
		case (c == '\'' || c == '"') && (i == 0 || strings.ContainsRune(" \t:[{,-?", rune(line[i-1]))):
			quote = c
		case c == '#' && (i == 0 || line[i-1] == ' ' || line[i-1] == '\t'):
			return line[i:], true
		}
	}
	return "", false
}

var blockScalarIndicator = regexp.MustCompile(`(^|[:\-]\s+|^\s*)[|>][0-9+-]*$`)

func opensBlockScalar(line string) bool {
	return blockScalarIndicator.MatchString(strings.TrimRight(line, " \t"))
}

func checkShell(path string, src []byte) ([]finding, error) {
	comments := shellComments(lines(src), 0)
	return reject(path, comments, isShebang), nil
}

func isShebang(text string) bool {
	return strings.HasPrefix(text, "#!")
}

var heredocStart = regexp.MustCompile(`<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)(['"]?)`)

func shellComments(src []string, firstLine int) []comment {
	var out []comment
	heredocEnd := ""
	for n, line := range src {
		if heredocEnd != "" {
			if strings.TrimLeft(line, "\t") == heredocEnd {
				heredocEnd = ""
			}
			continue
		}
		if n == 0 && firstLine == 0 && strings.HasPrefix(line, "#!") {
			out = append(out, comment{line: 1, text: line})
			continue
		}
		code := line
		if text, ok := shellLineComment(line); ok {
			out = append(out, comment{line: firstLine + n + 1, text: text})
			code = line[:len(line)-len(text)]
		}
		if m := heredocStart.FindStringSubmatch(code); m != nil {
			heredocEnd = m[2]
		}
	}
	return out
}

func shellLineComment(line string) (string, bool) {
	var quote byte
	for i := 0; i < len(line); i++ {
		c := line[i]
		switch {
		case quote == '\'':
			if c == '\'' {
				quote = 0
			}
		case c == '\\':
			i++
		case quote == '"':
			if c == '"' {
				quote = 0
			}
		case c == '\'' || c == '"':
			quote = c
		case c == '#' && (i == 0 || strings.ContainsRune(" \t;|&(", rune(line[i-1]))):
			return line[i:], true
		}
	}
	return "", false
}

func checkMakefile(path string, src []byte) ([]finding, error) {
	var out []finding
	all := lines(src)
	for n, line := range all {
		if strings.HasPrefix(line, "\t") {
			recipe := strings.ReplaceAll(line, "$$", "$_")
			for _, c := range shellComments([]string{recipe}, n) {
				out = append(out, finding{path: path, line: c.line, text: c.text})
			}
			continue
		}
		text, ok := makeLineComment(line)
		if !ok || makeHelpTarget.MatchString(line) && strings.HasPrefix(text, "## ") {
			continue
		}
		out = append(out, finding{path: path, line: n + 1, text: text})
	}
	return out, nil
}

func makeLineComment(line string) (string, bool) {
	for i := 0; i < len(line); i++ {
		switch line[i] {
		case '\\':
			i++
		case '#':
			return line[i:], true
		}
	}
	return "", false
}

func lines(src []byte) []string {
	return strings.Split(strings.ReplaceAll(string(src), "\r\n", "\n"), "\n")
}

func firstLine(s string) string {
	first, _, cut := strings.Cut(s, "\n")
	if cut {
		return first + " …"
	}
	return first
}
