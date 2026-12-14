// Package org is the service layer for the organization structure (PLAN
// phase 1, J-A1): tenant settings, divisions, division supervisors and
// teams. Handlers decode and validate input, then call a Service method;
// the service authorizes (authz), runs in the tenant transaction, applies
// business rules, records the audit event in the same transaction, and
// returns domain values. Tenant and actor come only from the session
// (authz.Principal in ctx), never from the client.
package org

import (
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

// TxRunner runs fn in the caller's tenant transaction (handlers.Deps.InTx:
// reuses the idempotency transaction when there is one).
type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

// Service implements tenant, division and team use cases.
type Service struct {
	InTx TxRunner
	// TodayFor is the current calendar date in the caller's organization time
	// zone (handlers.Deps.TodayFor; injectable clock). Nil: time.Now in the
	// principal's time zone. Used for Division.objective_count (current year).
	TodayFor func(ctx context.Context) time.Time
}

// currentYear is the current calendar year in the organization time zone.
func (s *Service) currentYear(ctx context.Context, p authz.Principal) int16 {
	if s.TodayFor != nil {
		return int16(s.TodayFor(ctx).Year()) //nolint:gosec // calendar year
	}
	return int16(time.Now().In(p.Loc()).Year()) //nolint:gosec // calendar year
}

// Person is a compact user reference (UserSummary).
type Person struct {
	ID          uuid.UUID
	Name        string
	Role        string
	DivisionIDs []uuid.UUID // nil = not included
	// Teams: the user's teams in the requested division (GET /people with
	// division_id only); nil = not included.
	Teams []TeamRef
}

// TeamRef is a compact team reference (openapi TeamSummary).
type TeamRef struct {
	ID   uuid.UUID
	Name string
}

// Tenant is the caller's organization.
type Tenant struct {
	ID   uuid.UUID
	Name string
	Tone string
	// TimeZone is the IANA organization time zone (tenants.timezone).
	TimeZone string
	// AuditRetentionDays is tenants.audit_retention_days (30–3650, default 365).
	AuditRetentionDays int32
	Version            int32
}

// Division with its supervisors.
type Division struct {
	ID          uuid.UUID
	Name        string
	Vision      *string
	Missions    []Mission // active, in order
	Supervisors []Person
	TeamCount   int32
	// MemberCount: distinct active users in the division's teams or among its
	// supervisors. ObjectiveCount: non-deleted objectives of the current year
	// (organization time zone).
	MemberCount    int32
	ObjectiveCount int32
	// ArchivedAt: nil while active (divisions.archived_at, migration 000034).
	ArchivedAt *time.Time
	Version    int32
	CreatedAt  time.Time
	UpdatedAt  time.Time
}

// Team with an optional member list (nil for list items).
type Team struct {
	ID          uuid.UUID
	DivisionID  uuid.UUID
	Name        string
	MemberCount int32
	Members     []Person
	Version     int32
	CreatedAt   time.Time
	UpdatedAt   time.Time
}

// ErrVersionMismatch is 412 version_mismatch (stale If-Match).
var ErrVersionMismatch = apperr.New(apperr.ErrPrecondition, httpx.CodeVersionMismatch,
	"The resource was changed by someone else. Reload and retry.")

// CheckVersion returns ErrVersionMismatch when want != current.
func CheckVersion(want, current int32) error {
	if want != current {
		return ErrVersionMismatch
	}
	return nil
}

// IsUniqueViolation reports a Postgres unique_violation on constraint (any
// constraint when constraint is "").
func IsUniqueViolation(err error, constraint string) bool {
	pgErr, ok := errors.AsType[*pgconn.PgError](err)
	return ok && pgErr.Code == "23505" && (constraint == "" || pgErr.ConstraintName == constraint)
}

func notFoundIfNoRows(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return apperr.ErrNotFound
	}
	return err
}

func textPtr(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	s := t.String
	return &s
}

func ptrText(s *string) pgtype.Text {
	if s == nil {
		return pgtype.Text{}
	}
	return pgtype.Text{String: *s, Valid: true}
}

// UTC returns the timestamp in UTC (RFC 3339 responses).
func UTC(t pgtype.Timestamptz) time.Time { return t.Time.UTC() }

// timePtr returns the timestamp in UTC, or nil when NULL.
func timePtr(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	u := t.Time.UTC()
	return &u
}
