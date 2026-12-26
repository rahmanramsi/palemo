package config_test

import (
	"testing"

	"github.com/palemo/palemo/v2/api/internal/platform/config"
)

func TestCanvasEditorDir(t *testing.T) {
	t.Parallel()
	for value, want := range map[string]string{"": config.DefaultCanvasEditorDir, "/srv/palemo/editor": "/srv/palemo/editor"} {
		cfg, err := config.Load(func(k string) string {
			return map[string]string{"APP_ENV": "test", "DATABASE_URL": "postgres://app@db:5432/palemo", "PALEMO_CANVAS_EDITOR_DIR": value}[k]
		})
		if err != nil || cfg.CanvasEditorDir != want {
			t.Errorf("PALEMO_CANVAS_EDITOR_DIR=%q: %v", value, err)
		}
	}
}
