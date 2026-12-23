package collab

import (
	"context"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/files"
)

type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

type Service struct {
	InTx   TxRunner
	Events Enqueuer
	Files  *files.Service
}

func (s *Service) events() Enqueuer {
	if s.Events == nil {
		return Inline{}
	}
	return s.Events
}

type Person struct {
	ID         uuid.UUID
	Name       string
	TenantRole string
}

func tsAt(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }

func tsPtr(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	u := t.Time.UTC()
	return &u
}

func principal(ctx context.Context) (authz.Principal, error) { return authz.MustPrincipal(ctx) }
