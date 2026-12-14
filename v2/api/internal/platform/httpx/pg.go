package httpx

import (
	"context"
	"errors"
	"net/http"

	"github.com/jackc/pgx/v5/pgconn"
)

// Postgres SQLSTATEs mapped by the HTTP layer.
const (
	sqlstateUniqueViolation    = "23505" // unique_violation
	sqlstateQueryCanceled      = "57014" // query_canceled (statement_timeout, cancel request)
	sqlstateLockNotAvailable   = "55P03" // lock_not_available (lock_timeout, NOWAIT)
	sqlstateIdleInTxTimeout    = "25P03" // idle_in_transaction_session_timeout
	sqlstateTransactionTimeout = "25P04" // transaction_timeout (PostgreSQL 17+)
	sqlstateDeadlockDetected   = "40P01" // deadlock_detected
	sqlstateSerialization      = "40001" // serialization_failure
)

func pgCode(err error) string {
	if pgErr, ok := errors.AsType[*pgconn.PgError](err); ok {
		return pgErr.Code
	}
	return ""
}

// isUniqueViolation reports a Postgres unique_violation (SQLSTATE 23505),
// which maps to 409 when a service did not translate it itself.
func isUniqueViolation(err error) bool { return pgCode(err) == sqlstateUniqueViolation }

// timeoutProblem maps deadline and database timeout errors (PLAN §2c):
//
//	context.DeadlineExceeded (handler deadline)  → 503 timeout
//	57014 query_canceled / statement_timeout     → 503 query_timeout
//	25P03 / 25P04 idle-in-tx / transaction       → 503 transaction_timeout
//	55P03 lock_not_available (lock_timeout)      → 409 lock_timeout
//	40P01 deadlock_detected                      → 409 lock_timeout
//	40001 serialization_failure                  → 409 lock_timeout
//
// All carry Retry-After (and are logged at WARN by WriteError). Deadlocks
// and serialization failures abort the whole transaction (including any
// idempotency claim), so retrying is safe; they reuse lock_timeout, the
// documented retryable lock-contention code. The request deadline is checked first: when it
// fires, pgx cancels the running statement and Postgres reports 57014 too.
// The Postgres message (which may quote identifiers) never reaches clients.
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
