package tasks

import (
	"errors"
	"strings"
	"uuid"
)

const rankDigits = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"

const MaxRankLength = 1000

var ErrRankOrder = errors.New("tasks: rank bounds out of order")

func RankBetween(lower, upper string) (string, error) {
	if upper != "" && lower >= upper {
		return "", ErrRankOrder
	}
	if strings.HasSuffix(lower, "0") || strings.HasSuffix(upper, "0") {
		return "", ErrRankOrder
	}
	return rankMidpoint(lower, upper), nil
}

func rankMidpoint(a, b string) string {
	if b != "" {
		n := 0
		for n < len(b) && digitAt(a, n) == b[n] {
			n++
		}
		if n > 0 {
			return b[:n] + rankMidpoint(tail(a, n), b[n:])
		}
	}
	da := 0
	if a != "" {
		da = strings.IndexByte(rankDigits, a[0])
	}
	db := len(rankDigits)
	if b != "" {
		db = strings.IndexByte(rankDigits, b[0])
	}
	if db-da > 1 {
		return string(rankDigits[(da+db+1)/2])
	}
	if len(b) > 1 {
		return b[:1]
	}
	return string(rankDigits[da]) + rankMidpoint(tail(a, 1), "")
}

func digitAt(s string, i int) byte {
	if i < len(s) {
		return s[i]
	}
	return '0'
}

func tail(s string, n int) string {
	if n >= len(s) {
		return ""
	}
	return s[n:]
}

func NewTaskRank(id uuid.UUID) string {
	return "1" + strings.ReplaceAll(id.String(), "-", "") + "V"
}
