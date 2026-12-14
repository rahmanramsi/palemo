package auth_test

import (
	"net/http"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/auth"
	"github.com/palemo/palemo/v2/api/internal/platform/cookies"
)

// TestSessionCookieFollowsPolicy: the session service writes the cookie the
// shared policy names; the default (zero) policy stays __Host- + Secure.
func TestSessionCookieFollowsPolicy(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		cfg    auth.Config
		name   string
		secure bool
	}{
		{auth.DefaultConfig, auth.CookieName, true},
		{auth.Config{Cookies: cookies.New(true)}, cookies.DevSessionName, false},
	} {
		s := auth.NewService(nil, tc.cfg, nil)
		c, err := http.ParseSetCookie(s.ClearCookie())
		if err != nil {
			t.Fatal(err)
		}
		if c.Name != tc.name || c.Secure != tc.secure || !c.HttpOnly || c.SameSite != http.SameSiteLaxMode || c.MaxAge >= 0 {
			t.Errorf("ClearCookie = %+v, want name %q secure %v", c, tc.name, tc.secure)
		}
	}
}
