package collab

import (
	"context"
	"html"
	"regexp"
	"strings"
	"unicode"
	"uuid"

	"github.com/palemo/palemo/api/internal/platform/db/q"
)

const (
	MaxNoteExcerpt = 200
	escapedBase    = '\uE000'
	markdownMarks  = "\\`*_{}[]()#+-.!~>|<\"'&"
)

type reviewNotice struct {
	kind     string
	reviewID uuid.UUID
	taskID   uuid.UUID
}

var decisionStatus = map[string]string{
	KindReviewApproved:          "approved",
	KindReviewRevisionRequested: "revision_requested",
	KindReviewRejected:          "rejected",
}

func (n reviewNotice) standsFor(r q.ReviewNotesForNoticesRow) bool {
	if n.taskID != r.TaskID {
		return false
	}
	if n.kind == KindReviewRequested {
		return r.Status != "withdrawn"
	}
	return decisionStatus[n.kind] == r.Status
}

func reviewExcerpts(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, notices []reviewNotice) (map[reviewNotice]*string, error) {
	in := q.ReviewNotesForNoticesParams{TenantID: tenantID, RequestedIds: []uuid.UUID{}, DecidedIds: []uuid.UUID{}}
	for _, n := range notices {
		if n.kind == KindReviewRequested {
			in.RequestedIds = append(in.RequestedIds, n.reviewID)
		} else if decisionStatus[n.kind] != "" {
			in.DecidedIds = append(in.DecidedIds, n.reviewID)
		}
	}
	out := map[reviewNotice]*string{}
	if len(in.RequestedIds)+len(in.DecidedIds) == 0 {
		return out, nil
	}
	rows, err := qq.ReviewNotesForNotices(ctx, in)
	if err != nil {
		return nil, err
	}
	type noteKey struct {
		id        uuid.UUID
		requested bool
	}
	by := make(map[noteKey]q.ReviewNotesForNoticesRow, len(rows))
	for _, r := range rows {
		by[noteKey{r.ID, r.Requested}] = r
	}
	for _, n := range notices {
		r, ok := by[noteKey{n.reviewID, n.kind == KindReviewRequested}]
		if !ok || !n.standsFor(r) {
			continue
		}
		if s := NoteExcerpt(r.Note); s != "" {
			out[n] = &s
		}
	}
	return out, nil
}

var (
	mdFence      = regexp.MustCompile("^\\s{0,3}(`{3,}|~{3,})")
	mdRule       = regexp.MustCompile(`^\s{0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,}|=+\s*)$`)
	mdTableRule  = regexp.MustCompile(`^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)+\|?\s*$`)
	mdDefinition = regexp.MustCompile(`^\s{0,3}\[[^\]]+\]:\s*\S+.*$`)
	mdBlockStart = regexp.MustCompile(`^\s*(?:>\s?|#{1,6}(?:\s+|$)|[-*+](?:\s+|$)(?:\[[ xX]\](?:\s+|$))?|\d{1,9}[.)](?:\s+|$))`)
	mdHeadingEnd = regexp.MustCompile(`\s+#+\s*$`)
	mdEscape     = regexp.MustCompile("\\\\([\\\\`*_{}\\[\\]()#+\\-.!~>|<\"'&])")
	mdCode       = regexp.MustCompile("(`{1,2})([^`]+)(`{1,2})")
	mdImage      = regexp.MustCompile(`!\[([^\]]*)\](?:\([^)]*\)|\[[^\]]*\])`)
	mdLink       = regexp.MustCompile(`\[([^\]]+)\](?:\((?:[^()]|\([^()]*\))*\)|\[[^\]]*\])`)
	mdAutolink   = regexp.MustCompile(`<((?:https?://|mailto:)[^>\s]+)>`)
	mdBreak      = regexp.MustCompile(`(?i)<br\s*/?>`)
	mdTag        = regexp.MustCompile(`</?[a-zA-Z][^<>]*>`)
	mdStrong     = regexp.MustCompile(`\*\*(\S(?:[^*]*[^\s*])?)\*\*`)
	mdEmphasis   = regexp.MustCompile(`\*(\S(?:[^*]*[^\s*])?)\*`)
	mdStrike     = regexp.MustCompile(`~~(\S(?:[^~]*[^\s~])?)~~`)
	mdUnderline  = regexp.MustCompile(`(^|[^\pL\pN_])(_{1,3})([^\s_](?:[^_]*[^\s_])?)(_{1,3})($|[^\pL\pN_])`)
)

func markTables() (toPrivate, toMark map[rune]rune) {
	toPrivate, toMark = map[rune]rune{}, map[rune]rune{}
	private := escapedBase
	for _, mark := range markdownMarks {
		toPrivate[mark], toMark[private] = private, mark
		private++
	}
	return toPrivate, toMark
}

var privateOf, markOf = markTables()

func swapRunes(s string, table map[rune]rune) string {
	return strings.Map(func(r rune) rune {
		if to, ok := table[r]; ok {
			return to
		}
		return r
	}, s)
}

func protect(s string) string { return swapRunes(s, privateOf) }

func unprotect(s string) string { return swapRunes(s, markOf) }

func dropPrivateMarks(s string) string {
	return strings.Map(func(r rune) rune {
		if _, ok := markOf[r]; ok {
			return -1
		}
		return r
	}, s)
}

func plainLine(line string) string {
	for range 8 {
		cut := mdBlockStart.ReplaceAllString(line, "")
		if cut == line {
			break
		}
		line = cut
	}
	line = mdHeadingEnd.ReplaceAllString(line, "")
	if t := strings.TrimSpace(line); strings.HasPrefix(t, "|") && strings.HasSuffix(t, "|") && len(t) > 1 {
		line = strings.ReplaceAll(strings.Trim(t, "|"), "|", " ")
	}
	return line
}

func plainInline(s string) string {
	s = mdEscape.ReplaceAllStringFunc(s, func(m string) string { return protect(m[1:]) })
	s = mdCode.ReplaceAllStringFunc(s, func(m string) string { return protect(strings.Trim(m, "`")) })
	s = mdBreak.ReplaceAllString(s, " ")
	s = mdAutolink.ReplaceAllStringFunc(s, func(m string) string { return protect(m[1 : len(m)-1]) })
	s = mdImage.ReplaceAllString(s, "$1")
	s = mdLink.ReplaceAllString(s, "$1")
	s = mdTag.ReplaceAllString(s, "")
	for range 3 {
		s = mdStrong.ReplaceAllString(s, "$1")
		s = mdEmphasis.ReplaceAllString(s, "$1")
		s = mdStrike.ReplaceAllString(s, "$1")
		s = mdUnderline.ReplaceAllString(s, "$1$3$5")
	}
	if strings.Trim(s, "*_~` \n\t") == "" {
		return ""
	}
	return unprotect(html.UnescapeString(s))
}

func NoteExcerpt(note string) string {
	note = dropPrivateMarks(strings.ToValidUTF8(note, ""))
	var b strings.Builder
	fence := ""
	for line := range strings.Lines(strings.NewReplacer("\r\n", "\n", "\r", "\n").Replace(note)) {
		line = strings.TrimRight(line, "\n")
		if m := mdFence.FindStringSubmatch(line); m != nil && (fence == "" || strings.HasPrefix(m[1], fence)) {
			if fence == "" {
				fence = m[1]
			} else {
				fence = ""
			}
			continue
		}
		switch {
		case fence != "":
			line = protect(line)
		case mdRule.MatchString(line), mdTableRule.MatchString(line), mdDefinition.MatchString(line):
			continue
		default:
			line = plainLine(line)
		}
		b.WriteString(line)
		b.WriteByte('\n')
	}
	return clipLine(plainInline(b.String()), MaxNoteExcerpt)
}

func clipLine(s string, limit int) string {
	s = strings.Map(func(r rune) rune {
		switch {
		case unicode.IsSpace(r):
			return ' '
		case r == '\u200d' || r == '\u200c':
			return r
		case unicode.In(r, unicode.Cc, unicode.Cf):
			return -1
		}
		return r
	}, s)
	s = strings.Join(strings.Fields(s), " ")
	rs := []rune(s)
	if len(rs) <= limit {
		return s
	}
	return strings.TrimRight(string(rs[:limit-1]), " ") + "…"
}
