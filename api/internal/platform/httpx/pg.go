package httpx

import (
	"context"
	"errors"
	"net/http"

	"github.com/jackc/pgx/v5/pgconn"
)

const (
	sqlstateUniqueViolation    = "23505"
	sqlstateQueryCanceled      = "57014"
	sqlstateLockNotAvailable   = "55P03"
	sqlstateIdleInTxTimeout    = "25P03"
	sqlstateTransactionTimeout = "25P04"
	sqlstateDeadlockDetected   = "40P01"
	sqlstateSerialization      = "40001"
)

func pgCode(err error) string {
	if pgErr, ok := errors.AsType[*pgconn.PgError](err); ok {
		return pgErr.Code
	}
	return ""
}

func isUniqueViolation(err error) bool { return pgCode(err) == sqlstateUniqueViolation }

func timeoutProblem(err error) (Problem, bool) {
	var p Problem
	switch {
	case errors.Is(err, context.DeadlineExceeded):
		p = NewProblem(http.StatusServiceUnavailable, CodeTimeout, "The request took too long. Try again.")
	default:
		switch pgCode(err) {
		case sqlstateQueryCanceled:
			p = NewProblem(http.StatusServiceUnavailable, CodeQueryTimeout, "The database query took too long. Try again.")
		case sqlstateIdleInTxTimeout, sqlstateTransactionTimeout:
			p = NewProblem(http.StatusServiceUnavailable, CodeTransactionTimeout, "The database transaction took too long. Try again.")
		case sqlstateLockNotAvailable, sqlstateDeadlockDetected, sqlstateSerialization:
			p = NewProblem(http.StatusConflict, CodeLockTimeout, "The resource is busy. Try again.")
		default:
			return Problem{}, false
		}
	}
	p.RetryAfter = retryAfterSeconds
	return p, true
}
