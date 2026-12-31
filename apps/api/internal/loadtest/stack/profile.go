package stack

import (
	"context"
	_ "embed"
	"encoding/json/v2"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
)

const (
	profileAddress = "127.0.0.1:6071"
	profileFile    = "loadprofile.go"
)

//go:embed profile.go.txt
var profileSource []byte

func profiled(root, dir string) (overlay string, err error) {
	added, err := filepath.Abs(filepath.Join(root, "cmd", "api", profileFile))
	if err != nil {
		return "", err
	}
	source, err := filepath.Abs(filepath.Join(dir, profileFile))
	if err != nil {
		return "", err
	}
	if err := os.WriteFile(source, profileSource, 0o600); err != nil {
		return "", err
	}
	raw, err := json.Marshal(map[string]map[string]string{"Replace": {added: source}})
	if err != nil {
		return "", err
	}
	overlay, err = filepath.Abs(filepath.Join(dir, "overlay.json"))
	if err != nil {
		return "", err
	}
	return overlay, os.WriteFile(overlay, raw, 0o600)
}

func SaveProfile(ctx context.Context, query, path string) error {
	r, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://"+profileAddress+"/debug/pprof/"+query, nil)
	if err != nil {
		return err
	}
	response, err := http.DefaultClient.Do(r)
	if err != nil {
		return err
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK {
		return fmt.Errorf("profile %s: status %d", query, response.StatusCode)
	}
	raw, err := io.ReadAll(response.Body)
	if err != nil {
		return err
	}
	return os.WriteFile(path, raw, 0o600)
}
