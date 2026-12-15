//go:build !devlogin

package auth

import (
	"context"
	"net/http"

	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
)

const DevLoginCompiled = false

func (*Service) DevLogin(context.Context, *http.Request, bool, string) (Identity, string, error) {
	return Identity{}, "", apperr.ErrNotFound
}
