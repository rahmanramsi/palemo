package collab

import (
	"strings"
	"testing"
)

func TestNestedTooDeep(t *testing.T) {
	t.Parallel()
	for name, c := range map[string]struct {
		text string
		want bool
	}{
		"quotes at the limit":  {strings.Repeat(">", 50) + "a", false},
		"quotes over":          {strings.Repeat(">", 51) + "a", true},
		"spaced quotes over":   {"a\r\n" + strings.Repeat("> ", 51) + "a", true},
		"bullets over":         {strings.Repeat("- ", 51) + "a", true},
		"numbers over":         {strings.Repeat("1. ", 51) + "a", true},
		"mixed over":           {strings.Repeat("> 1) * ", 17) + "a", true},
		"divider":              {strings.Repeat("- ", 200), false},
		"star divider":         {strings.Repeat("*", 200), false},
		"quotes inside a line": {"a " + strings.Repeat(">", 200), false},
		"many quoted lines":    {strings.Repeat("> a\n", 200), false},
		"empty":                {"", false},
	} {
		if got := NestedTooDeep(c.text); got != c.want {
			t.Errorf("%s: got %v, want %v", name, got, c.want)
		}
	}
}
