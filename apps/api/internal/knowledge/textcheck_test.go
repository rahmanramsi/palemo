package knowledge

import (
	"maps"
	"testing"

	"github.com/palemo/palemo/api/internal/doctext"
	dt "github.com/palemo/palemo/api/internal/docx/docxtest"
	"github.com/palemo/palemo/api/internal/richdoc"
)

func TestConversionReportsTextTheConverterLost(t *testing.T) {
	t.Parallel()
	data := dt.Minimal("satu dua tiga")
	convert := func(change func(*richdoc.Imported, *sourceText)) converted {
		t.Helper()
		imported, err := richdoc.Import(t.Context(), data)
		if err != nil {
			t.Fatal(err)
		}
		source := wordText(t.Context(), data, imported.Omitted)
		change(&imported, &source)
		out, err := checkConversion(t.Context(), imported, source, "x")
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	got := convert(func(*richdoc.Imported, *sourceText) {})
	if len(got.losses) != 0 || !got.lossesComplete {
		t.Fatalf("whole text: %+v, complete %v", got.losses, got.lossesComplete)
	}
	got = convert(func(in *richdoc.Imported, _ *sourceText) { in.Document.Doc.Content[0].Content[0].Text = "satu" })
	if len(got.losses) != 1 || got.losses[0] != (Loss{Code: "missing_text", Effect: "lost", Count: 7}) || got.lossesComplete {
		t.Fatalf("lost text: %+v, complete %v", got.losses, got.lossesComplete)
	}
	got = convert(func(_ *richdoc.Imported, source *sourceText) { *source = sourceText{} })
	if len(got.losses) != 1 || got.losses[0].Code != "unread_part" || got.lossesComplete {
		t.Fatalf("unread source: %+v, complete %v", got.losses, got.lossesComplete)
	}
}

func TestCountMissingTextNeedsAnExplanation(t *testing.T) {
	t.Parallel()
	source, omitted := &doctext.Tally{}, &doctext.Tally{}
	source.Add(doctext.Main, "abc", 1)
	omitted.Add(doctext.Main, "c", 1)
	losses := map[string]int{richdoc.LossHiddenText: 1}
	if countMissingText(losses, sourceText{tally: source, complete: true}, &doctext.Tally{}, omitted) {
		t.Fatal("complete")
	}
	if want := map[string]int{richdoc.LossHiddenText: 1, richdoc.LossMissingText: 2}; !maps.Equal(losses, want) {
		t.Fatalf("losses %v, want %v", losses, want)
	}
}
