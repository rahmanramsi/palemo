//go:build devlogin

package auth

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

// DevLoginCompiled reports whether this binary contains the dev login
// (build tag devlogin; `make run` sets it, `make build` does not).
const DevLoginCompiled = true

// DevLogin creates a session for an existing active user by email. It
// answers 404 unless enabled (APP_ENV=development, decided by the caller)
// and fails closed otherwise. Unknown, deactivated and ambiguous emails (the
// address exists in several tenants) all get the same 422 so the response
// does not reveal which case applied. The presented session, if any, is
// revoked (token rotation). Returns the identity and the Set-Cookie value.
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
	id, err := s.load(ctx, u.TenantID, u.UserID, uuid.Nil(), false)
	if err != nil {
		return Identity{}, "", err
	}
	id.Provider = ProviderDev
	return id, cookie, nil
}
