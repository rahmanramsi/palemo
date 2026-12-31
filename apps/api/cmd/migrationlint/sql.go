package main

import (
	"regexp"
	"slices"
	"strings"
	"unicode"
)

type tokenKind int

const (
	wordToken tokenKind = iota
	stringToken
	dollarToken
	symbolToken
)

type token struct {
	kind tokenKind
	text string
}

type statement struct {
	tokens []token
}

var dollarQuote = regexp.MustCompile(`^\$([A-Za-z_][A-Za-z0-9_]*)?\$`)

func isWordRune(r rune) bool {
	return r == '_' || r == '$' || unicode.IsLetter(r) || unicode.IsDigit(r)
}

func tokenize(sql string) []token {
	var out []token
	for i := 0; i < len(sql); {
		rest := sql[i:]
		switch {
		case strings.HasPrefix(rest, "--"):
			i += lengthUntil(rest, "\n", 0)
		case strings.HasPrefix(rest, "/*"):
			i += blockCommentLength(rest)
		case rest[0] == '\'':
			n := quotedLength(rest, '\'', len(out) > 0 && out[len(out)-1] == token{wordToken, "e"} && i > 0 && (sql[i-1] == 'e' || sql[i-1] == 'E'))
			out = append(out, token{stringToken, strings.TrimSuffix(rest[1:n], "'")})
			i += n
		case rest[0] == '"':
			n := quotedLength(rest, '"', false)
			out = append(out, token{wordToken, strings.TrimSuffix(rest[1:n], `"`)})
			i += n
		case dollarQuote.MatchString(rest):
			tag := dollarQuote.FindString(rest)
			n := lengthUntil(rest, tag, len(tag))
			out = append(out, token{dollarToken, strings.TrimSuffix(rest[len(tag):n], tag)})
			i += n
		case unicode.IsSpace(rune(rest[0])):
			i++
		default:
			n := strings.IndexFunc(rest, func(r rune) bool { return !isWordRune(r) })
			if n < 0 {
				n = len(rest)
			}
			if n == 0 {
				out = append(out, token{symbolToken, rest[:1]})
				i++
				continue
			}
			out = append(out, token{wordToken, strings.ToLower(rest[:n])})
			i += n
		}
	}
	return out
}

func lengthUntil(s, end string, from int) int {
	if at := strings.Index(s[from:], end); at >= 0 {
		return from + at + len(end)
	}
	return len(s)
}

func blockCommentLength(s string) int {
	depth := 0
	for i := 0; i < len(s); {
		switch {
		case strings.HasPrefix(s[i:], "/*"):
			depth++
			i += 2
		case strings.HasPrefix(s[i:], "*/"):
			depth--
			i += 2
			if depth == 0 {
				return i
			}
		default:
			i++
		}
	}
	return len(s)
}

func quotedLength(s string, quote byte, backslashEscapes bool) int {
	for i := 1; i < len(s); i++ {
		switch {
		case backslashEscapes && s[i] == '\\':
			i++
		case s[i] == quote && i+1 < len(s) && s[i+1] == quote:
			i++
		case s[i] == quote:
			return i + 1
		}
	}
	return len(s)
}

func statements(sql string) []statement {
	var out []statement
	var current []token
	atomicBodyDepth := 0
	for _, t := range tokenize(sql) {
		if t.kind == symbolToken && t.text == ";" && atomicBodyDepth == 0 {
			if len(current) > 0 {
				out = append(out, statement{current})
			}
			current = nil
			continue
		}
		if t.kind == wordToken {
			switch {
			case t.text == "atomic" && len(current) > 0 && current[len(current)-1].text == "begin":
				atomicBodyDepth = 1
			case atomicBodyDepth > 0 && t.text == "case":
				atomicBodyDepth++
			case atomicBodyDepth > 0 && t.text == "end":
				atomicBodyDepth--
			}
		}
		current = append(current, t)
	}
	if len(current) > 0 {
		out = append(out, statement{current})
	}
	return out
}

func (s statement) render(showStrings bool) string {
	parts := make([]string, 0, len(s.tokens))
	for _, t := range s.tokens {
		switch {
		case t.kind == stringToken && !showStrings:
			parts = append(parts, "''")
		case t.kind == stringToken:
			parts = append(parts, "'"+t.text+"'")
		case t.kind == dollarToken:
			parts = append(parts, "$$")
		default:
			parts = append(parts, t.text)
		}
	}
	return strings.ReplaceAll(strings.Join(parts, " "), "public . ", "")
}

func (s statement) text() string { return s.render(false) }

var (
	opensBlock      = []string{"begin", "then", "else", "loop"}
	startsStatement = []string{"alter", "create", "delete", "drop", "execute", "grant", "insert", "perform", "revoke", "truncate", "update", "with"}
)

func (s statement) withoutBlockKeywords() []statement {
	var out []statement
	start := 0
	for i := 1; i < len(s.tokens); i++ {
		if s.tokens[i].kind == wordToken && slices.Contains(opensBlock, s.tokens[i-1].text) && slices.Contains(startsStatement, s.tokens[i].text) {
			out = append(out, statement{s.tokens[start:i]})
			start = i
		}
	}
	return append(out, statement{s.tokens[start:]})
}

func (s statement) expanded() []statement {
	if len(s.tokens) == 0 || s.tokens[0].text != "do" {
		return []statement{s}
	}
	var out []statement
	for _, t := range s.tokens {
		if t.kind != dollarToken && t.kind != stringToken {
			continue
		}
		for _, inner := range statements(t.text) {
			out = append(out, inner.withoutBlockKeywords()...)
			for _, dynamic := range inner.tokens {
				if dynamic.kind == stringToken || dynamic.kind == dollarToken {
					out = append(out, statements(dynamic.text)...)
				}
			}
		}
	}
	return out
}
