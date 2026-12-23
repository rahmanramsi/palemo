package tasknum

import (
	"context"
	"errors"
	"regexp"
	"strconv"
	"strings"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

const MaxNumber = 9007199254740991

var (
	ErrDivisionGone = errors.New("tasknum: division not found")

	keyPattern    = regexp.MustCompile(`^([A-Z0-9]{1,10})-([1-9][0-9]{0,15})$`)
	prefixPattern = regexp.MustCompile(`^[A-Z0-9]{1,10}$`)
)

func Claim(ctx context.Context, qq *q.Queries, tenantID, divisionID uuid.UUID, n int) (int64, error) {
	if n < 1 {
		return 0, errors.New("tasknum: claim needs at least one number")
	}
	last, err := qq.ClaimTaskNumbers(ctx, q.ClaimTaskNumbersParams{Amount: int64(n), TenantID: tenantID, ID: divisionID})
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, ErrDivisionGone
	}
	if err != nil {
		return 0, err
	}
	return last - int64(n) + 1, nil
}

func Key(prefix string, number int64) string {
	return prefix + "-" + strconv.FormatInt(number, 10)
}

func ParseKey(s string) (string, int64, bool) {
	m := keyPattern.FindStringSubmatch(strings.ToUpper(strings.TrimSpace(s)))
	if m == nil {
		return "", 0, false
	}
	n, err := strconv.ParseInt(m[2], 10, 64)
	if err != nil || n > MaxNumber {
		return "", 0, false
	}
	return m[1], n, true
}

func ValidPrefix(s string) bool { return prefixPattern.MatchString(s) }

func AutoPrefix(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, name string) (string, error) {
	if err := qq.LockDivisionTaskPrefixes(ctx, tenantID); err != nil {
		return "", err
	}
	return qq.NextDivisionTaskPrefix(ctx, q.NextDivisionTaskPrefixParams{Name: name, TenantID: tenantID})
}
