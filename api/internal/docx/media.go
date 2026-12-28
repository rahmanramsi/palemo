package docx

import (
	"errors"
	"net/http"
)

const MaxMediaBytes = 20 << 20

var ErrMediaNotFound = errors.New("docx: picture not found")

func SniffImage(head []byte) string {
	switch ct := http.DetectContentType(head); ct {
	case "image/png", "image/jpeg", "image/gif", "image/webp":
		return ct
	}
	return ""
}
