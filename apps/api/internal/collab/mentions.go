package collab

import (
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"
	"uuid"

	"github.com/palemo/palemo/api/internal/platform/apperr"
)

const (
	MaxBodyChars       = 4000
	MaxMentions        = 20
	CodeMentionDenied  = "mention_not_allowed"
	CodeTooManyMention = "too_many_mentions"
	CodeCommentDeleted = "comment_deleted"
)

var mentionToken = regexp.MustCompile(`@\[user:([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\]`)

func ParseMentions(body string) []uuid.UUID {
	out := []uuid.UUID{}
	for _, m := range mentionToken.FindAllStringSubmatch(body, -1) {
		id, err := uuid.Parse(m[1])
		if err != nil || slices.Contains(out, id) {
			continue
		}
		out = append(out, id)
	}
	return out
}

func NormalizeBody(raw string) (string, error) {
	body := strings.TrimSpace(raw)
	v := &apperr.ValidationError{}
	switch {
	case body == "":
		v.Add("body", "required", "Write a comment.")
	case utf8.RuneCountInString(body) > MaxBodyChars:
		v.Add("body", "too_long", "A comment has at most 4000 characters.")
	case NestedTooDeep(body):
		v.Add("body", "invalid_format", "Quotes and lists nest at most 50 levels.")
	case len(ParseMentions(body)) > MaxMentions:
		v.Add("body", CodeTooManyMention, "A comment mentions at most 20 people.")
	}
	return body, v.OrNil()
}

func mentionDenied() error {
	v := &apperr.ValidationError{}
	v.Add("body", CodeMentionDenied, "Only people who can open this task can be mentioned.")
	return v
}

func without(ids []uuid.UUID, drop ...uuid.UUID) []uuid.UUID {
	out := make([]uuid.UUID, 0, len(ids))
	for _, id := range ids {
		if !slices.Contains(drop, id) && !slices.Contains(out, id) {
			out = append(out, id)
		}
	}
	return out
}
