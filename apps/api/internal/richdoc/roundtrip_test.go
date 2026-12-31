package richdoc_test

import (
	"bytes"
	"context"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/palemo/palemo/api/internal/richdoc"
)

func TestStoredDocumentsSurviveWord(t *testing.T) {
	t.Parallel()
	picture := richdoc.Picture{MediaType: "image/png", Bytes: pngBytes(t)}
	name, _, err := richdoc.NewPicture(picture.Bytes)
	if err != nil {
		t.Fatal(err)
	}
	for file, raw := range storedFixtures(t, "valid") {
		raw = bytes.ReplaceAll(raw, []byte("0123456789abcdef0123456789abcdef.png"), []byte(name))
		raw = bytes.ReplaceAll(raw, []byte("fedcba9876543210fedcba9876543210.webp"), []byte(name))
		checked, err := richdoc.Validate(raw)
		if err != nil {
			t.Fatal(err)
		}
		var comments []richdoc.Comment
		for _, g := range checked.Groups {
			c := richdoc.Comment{Group: g}
			c.ID, c.Author, c.Text = g, "Rina", "komentar "+g
			comments = append(comments, c)
		}
		data, losses, err := richdoc.ExportWithLosses(context.Background(), checked.Document, map[string]richdoc.Picture{name: picture}, comments)
		if err != nil {
			t.Fatal(err)
		}
		if folder := os.Getenv("RICHDOC_EXPORTS"); folder != "" {
			if err := os.WriteFile(filepath.Join(folder, file+".docx"), data, 0o600); err != nil {
				t.Fatal(err)
			}
		}
		checkWordFile(t, data)
		again := importDocument(t, data)
		mustRoundTrip(t, again)
		groups := map[string]string{}
		for _, c := range again.Comments {
			groups[c.Group] = c.Text[len("komentar "):]
		}
		richdoc.ScopeGroups(&again, func(g string) string { return groups[g] })
		if file == "valid-deepest.json" {
			if losses[richdoc.LossListLevel] == 0 {
				t.Errorf("%s: levels Word lacks were not recorded", file)
			}
			continue
		}
		before := simplified(checked.Document, 4)
		if after := simplified(again.Document, 4); !bytes.Equal(encode(t, before), encode(t, after)) {
			t.Errorf("%s changed\n%s\n%s", file, encode(t, before), encode(t, after))
		}
	}
}

func simplified(doc richdoc.Document, side int) richdoc.Document {
	var walk func([]richdoc.Node) []richdoc.Node
	walk = func(nodes []richdoc.Node) []richdoc.Node {
		out := slices.Clone(nodes)
		for i := range out {
			if out[i].Type == richdoc.TypeHardBreak {
				out[i].Marks = nil
			}
			if out[i].Type == richdoc.TypeImage && out[i].Attrs.Width == 0 {
				attrs := *out[i].Attrs
				attrs.Width, attrs.Height = side, side
				out[i].Attrs = &attrs
			}
			out[i].Content = walk(out[i].Content)
		}
		return out
	}
	doc.Doc.Content = walk(doc.Doc.Content)
	return doc
}
