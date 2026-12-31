package org

import (
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/httpx"
	"github.com/palemo/palemo/api/internal/platform/intconv"
)

type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

type Service struct {
	InTx     TxRunner
	TodayFor func(ctx context.Context) time.Time
}

func (s *Service) currentYear(ctx context.Context, p authz.Principal) int16 {
	if s.TodayFor != nil {
		return intconv.SaturateInt16(s.TodayFor(ctx).Year())
	}
	return intconv.SaturateInt16(time.Now().In(p.Loc()).Year())
}

func (s *Service) requireOnDivision(ctx context.Context, p authz.Principal, a authz.Action, r authz.Resource) error {
	refusal := authz.Require(ctx, a, r)
	if !errors.Is(refusal, apperr.ErrForbidden) || !p.SeesAllDivisions() {
		return refusal
	}
	err := s.InTx(ctx, func(tx pgx.Tx) error {
		_, err := q.New(tx).GetDivision(ctx, q.GetDivisionParams{TenantID: p.TenantID, ID: r.DivisionID})
		return notFoundIfNoRows(err)
	})
	if err != nil {
		return err
	}
	return refusal
}

type Person struct {
	ID          uuid.UUID
	Name        string
	TenantRole  string
	DivisionIDs []uuid.UUID
	Teams       []TeamRef
	OpenTasks   *int32
}

type TeamRef struct {
	ID   uuid.UUID
	Name string
}

type Tenant struct {
	ID                 uuid.UUID
	Name               string
	TimeZone           string
	AuditRetentionDays int32
	Version            int32
}

type Division struct {
	ID             uuid.UUID
	Name           string
	TaskPrefix     string
	Vision         *string
	Missions       []Mission
	Supervisors    []Person
	TeamCount      int32
	MemberCount    int32
	ObjectiveCount int32
	ArchivedAt     *time.Time
	Version        int32
	CreatedAt      time.Time
	UpdatedAt      time.Time
}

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

var ErrVersionMismatch = apperr.New(apperr.ErrPrecondition, httpx.CodeVersionMismatch,
	"The resource was changed by someone else. Reload and retry.")

func CheckVersion(want, current int32) error {
	if want != current {
		return ErrVersionMismatch
	}
	return nil
}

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

func UTC(t pgtype.Timestamptz) time.Time { return t.Time.UTC() }

func timePtr(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	u := t.Time.UTC()
	return &u
}
