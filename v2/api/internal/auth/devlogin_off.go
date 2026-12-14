//go:build !devlogin

package auth

import (
	"context"
	"net/http"

	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
)

// DevLoginCompiled reports whether this binary contains the dev login.
// Production builds (no devlogin build tag) contain no dev login code.
const DevLoginCompiled = false

// DevLogin always answers 404 in builds without the devlogin tag.
func (*Service) DevLogin(context.Context, *http.Request, bool, string) (Identity, string, error) {
	return Identity{}, "", apperr.ErrNotFound
}
