//go:build devlogin

package auth

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"uuid"

	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
)

const DevLoginCompiled = true

func (s *Service) DevLogin(ctx context.Context, r *http.Request, enabled bool, email string) (Identity, string, error) {
	if !enabled {
		return Identity{}, "", apperr.ErrNotFound
	}
	email = strings.ToLower(strings.TrimSpace(email))
	rows, err := q.New(s.pool).GlobalFindActiveUserByEmailForDevLogin(ctx, email)
	if err != nil {
		return Identity{}, "", fmt.Errorf("dev login lookup: %w", err)
	}
	if len(rows) != 1 || rows[0].Status != "active" {
		v := &apperr.ValidationError{}
		v.Add("email", "login_failed", "No single active user has this email.")
		return Identity{}, "", v
	}
	u := rows[0]
	cookie, err := s.Login(ctx, r, u.TenantID, u.UserID)
	if err != nil {
		return Identity{}, "", err
	}
	id, err := s.load(ctx, s.pool, u.TenantID, u.UserID, uuid.Nil(), false)
	if err != nil {
		return Identity{}, "", err
	}
	id.Provider = ProviderDev
	return id, cookie, nil
}
