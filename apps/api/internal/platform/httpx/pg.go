package httpx

import (
	"context"
	"errors"
	"net/http"

	"github.com/jackc/pgx/v5/pgconn"

	"github.com/palemo/palemo/api/internal/platform/apperr"
)

const (
	sqlstateUniqueViolation    = "23505"
	sqlstateQueryCanceled      = "57014"
	sqlstateLockNotAvailable   = "55P03"
	sqlstateIdleInTxTimeout    = "25P03"
	sqlstateTransactionTimeout = "25P04"
	sqlstateDeadlockDetected   = "40P01"
	sqlstateSerialization      = "40001"
	sqlstateNotInEncoding      = "22021"
	sqlstateUntranslatable     = "22P05"
	sqlstateAdminShutdown      = "57P01"
	sqlstateCrashShutdown      = "57P02"
	sqlstateCannotConnectNow   = "57P03"
	sqlstateTooManyConnections = "53300"
)

func pgCode(err error) string {
	if pgErr, ok := errors.AsType[*pgconn.PgError](err); ok {
		return pgErr.Code
	}
	return ""
}

func isUnstorableText(err error) bool {
	code := pgCode(err)
	return code == sqlstateNotInEncoding || code == sqlstateUntranslatable
}

func isUniqueViolation(err error) bool { return pgCode(err) == sqlstateUniqueViolation }

const retryAfterOutageSeconds = 2

func unavailableProblem(err error) (Problem, bool) {
	var detail string
	switch {
	case errors.Is(err, apperr.ErrOutcomeUnknown):
		detail = "The connection was lost while saving, so the change may or may not be saved. Repeat the request with the same Idempotency-Key, or reload first."
	case errors.Is(err, apperr.ErrOverloaded):
		detail = "The service is busy. Try again."
	case errors.Is(err, apperr.ErrDatabaseLost), isDatabaseUnreachable(err):
		detail = "The service is temporarily unavailable. Try again."
	default:
		return Problem{}, false
	}
	p := NewProblem(http.StatusServiceUnavailable, CodeUnavailable, detail)
	p.RetryAfter = retryAfterOutageSeconds
	return p, true
}

func isDatabaseUnreachable(err error) bool {
	switch pgCode(err) {
	case sqlstateAdminShutdown, sqlstateCrashShutdown, sqlstateCannotConnectNow, sqlstateTooManyConnections:
		return true
	}
	_, refused := errors.AsType[*pgconn.ConnectError](err)
	return refused && !errors.Is(err, context.Canceled) && !errors.Is(err, context.DeadlineExceeded)
}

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
