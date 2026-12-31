package drive

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/palemo/palemo/api/internal/loadtest/measure"
	"github.com/palemo/palemo/api/internal/loadtest/stack"
	"github.com/palemo/palemo/api/internal/platform/cookies"
)

const expiredToken = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"

func (t *tab) signIn(ctx context.Context) error {
	t.mu.Lock()
	t.token = expiredToken
	me := t.view.get(0, "getMe", nil)
	t.mu.Unlock()
	refused, err := t.run.exchange(ctx, me, expiredToken, false)
	if err != nil {
		return err
	}
	t.run.Recorder.Add(measure.Sample{Phase: t.run.phaseName(), Operation: "getMe:expired", Kind: measure.Read, Status: expectUnauthorized(refused.status)})
	start, err := t.navigate(ctx, "ecopaLoginRedirect", "/auth/ecopa/redirect?return_to=%2Ftasks", "")
	if err != nil {
		return err
	}
	authorize, err := url.Parse(start.Get("Location"))
	if err != nil {
		return err
	}
	binding := cookieNamed(start, cookies.New(false).Name(cookies.OIDCBinding))
	query := url.Values{"state": {authorize.Query().Get("state")}, "code": {stack.Subject(t.view.user)}}
	done, err := t.navigate(ctx, "ecopaLoginCallback", "/auth/ecopa/callback?"+query.Encode(), binding)
	if err != nil {
		return err
	}
	_, token, _ := strings.Cut(cookieNamed(done, cookies.SessionName), "=")
	if token == "" {
		return fmt.Errorf("sign-in ended at %s without a session", done.Get("Location"))
	}
	t.mu.Lock()
	t.token = token
	t.mu.Unlock()
	return nil
}

func expectUnauthorized(status int) int {
	if status == http.StatusUnauthorized {
		return http.StatusOK
	}
	return status
}

func cookieNamed(h http.Header, name string) string {
	for _, line := range h.Values("Set-Cookie") {
		if pair, _, _ := strings.Cut(line, ";"); strings.HasPrefix(pair, name+"=") {
			return pair
		}
	}
	return ""
}

func (t *tab) navigate(ctx context.Context, operation, path, cookie string) (http.Header, error) {
	ctx, cancel := context.WithTimeout(ctx, requestTimeout)
	defer cancel()
	r, err := http.NewRequestWithContext(ctx, http.MethodGet, t.run.Base+path, nil)
	if err != nil {
		return nil, err
	}
	if cookie != "" {
		r.Header.Set("Cookie", cookie)
	}
	started := time.Now()
	response, err := t.run.client.Do(r)
	if err != nil {
		return nil, err
	}
	_ = response.Body.Close()
	t.run.Recorder.Add(measure.Sample{Phase: t.run.phaseName(), Operation: operation, Kind: measure.Read, Status: response.StatusCode, Took: time.Since(started)})
	if response.StatusCode != http.StatusFound {
		return nil, fmt.Errorf("%s: status %d", operation, response.StatusCode)
	}
	return response.Header, nil
}
