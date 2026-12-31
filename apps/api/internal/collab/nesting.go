package collab

import "strings"

const maxNesting = 50

func NestedTooDeep(markdown string) bool {
	for line := range strings.FieldsFuncSeq(markdown, func(r rune) bool { return r == '\n' || r == '\r' }) {
		if !isDivider(line) && nestingOf(line) > maxNesting {
			return true
		}
	}
	return false
}

func isDivider(line string) bool {
	marks := strings.Map(func(r rune) rune {
		if r == ' ' || r == '\t' {
			return -1
		}
		return r
	}, line)
	return marks != "" && (strings.Trim(marks, "-") == "" || strings.Trim(marks, "*") == "")
}

func nestingOf(line string) int {
	count := 0
	for {
		rest, ok := cutBlockMark(strings.TrimLeft(line, " \t"))
		if !ok {
			return count
		}
		count++
		line = rest
	}
}

func cutBlockMark(line string) (string, bool) {
	if line == "" {
		return "", false
	}
	if line[0] == '>' {
		return line[1:], true
	}
	mark := 0
	if !strings.ContainsRune("-+*", rune(line[0])) {
		for mark < len(line) && mark < 9 && line[mark] >= '0' && line[mark] <= '9' {
			mark++
		}
		if mark == 0 || mark == len(line) || (line[mark] != '.' && line[mark] != ')') {
			return "", false
		}
	}
	rest := line[mark+1:]
	return rest, rest == "" || rest[0] == ' ' || rest[0] == '\t'
}
