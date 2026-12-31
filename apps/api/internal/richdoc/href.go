package richdoc

import (
	"fmt"
	"net/url"
	"strings"

	"github.com/palemo/palemo/api/internal/docx"
)

const notInAddress = " <>\"{}|\\^`"

func isHex(c byte) bool { return '0' <= c && c <= '9' || 'a' <= c|0x20 && c|0x20 <= 'f' }

func wordHref(raw string) (string, bool) {
	href, ok := docx.SafeHref(raw)
	if !ok {
		return "", false
	}
	var out strings.Builder
	for i := range len(href) {
		c := href[i]
		if strings.IndexByte(notInAddress, c) >= 0 || c == '%' && (i+2 >= len(href) || !isHex(href[i+1]) || !isHex(href[i+2])) {
			fmt.Fprintf(&out, "%%%02X", c)
			continue
		}
		out.WriteByte(c)
	}
	if _, err := url.Parse(out.String()); err != nil || !docx.ValidHref(out.String()) {
		return "", false
	}
	return out.String(), true
}
