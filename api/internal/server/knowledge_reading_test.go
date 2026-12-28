package server_test

import (
	"net/http"
	"reflect"
	"testing"
)

type readingRun struct {
	Text   string  `json:"text"`
	Href   *string `json:"href"`
	Bold   bool    `json:"bold"`
	Italic bool    `json:"italic"`
}

type readingBlock struct {
	Type         string           `json:"type"`
	Level        int              `json:"level"`
	Ordered      bool             `json:"ordered"`
	Number       int              `json:"number"`
	NumberStyle  string           `json:"number_style"`
	Marker       string           `json:"marker"`
	Continuation bool             `json:"continuation"`
	Inlines      []readingRun     `json:"inlines"`
	Rows         [][][]readingRun `json:"rows"`
}

type readingDetail struct {
	Version  int32 `json:"version"`
	Document *struct {
		VersionID string `json:"version_id"`
	} `json:"document"`
	Reading struct {
		Blocks []readingBlock `json:"blocks"`
	} `json:"reading"`
}

const readingCanvas = `{"value":"bold","bold":true},` +
	`{"type":"list","value":"","listId":"a","listType":"ol","listNumberStyle":"lowerAlpha","listFormat":"%1)","valueList":[{"value":"\nitem","listStartValue":3},{"value":"\nmore","listWrap":true}]},` +
	`{"type":"table","value":"","trList":[{"height":1,"tdList":[{"colspan":1,"rowspan":1,"value":[{"type":"hyperlink","value":"","url":"https://example.com/a","valueList":[{"value":"link","italic":true}]}]},{"colspan":1,"rowspan":1,"value":[]}]}]}`

func TestCanvasReadingInEveryView(t *testing.T) {
	t.Parallel()
	w := newCanvasWorld(t)
	href := "https://example.com/a"
	want := []readingBlock{
		{Type: "paragraph", Inlines: []readingRun{{Text: "bold", Bold: true}}, Rows: [][][]readingRun{}},
		{Type: "list_item", Ordered: true, Number: 3, NumberStyle: "lower_alpha", Marker: "c)", Inlines: []readingRun{{Text: "item"}}, Rows: [][][]readingRun{}},
		{Type: "list_item", Ordered: true, Continuation: true, Inlines: []readingRun{{Text: "more"}}, Rows: [][][]readingRun{}},
		{Type: "table", Inlines: []readingRun{}, Rows: [][][]readingRun{{{{Text: "link", Href: &href, Italic: true}}, {}}}},
	}
	check := func(view string, d readingDetail) {
		t.Helper()
		if !reflect.DeepEqual(d.Reading.Blocks, want) {
			t.Errorf("%s: %+v", view, d.Reading.Blocks)
		}
	}
	read := func(path string) readingDetail {
		t.Helper()
		return decodeAs[readingDetail](t, do(w.h, req(http.MethodGet, path, w.cookie, "")), http.StatusOK)
	}
	saved := decodeAs[readingDetail](t, do(w.h, putContent(w.item, w.cookie, w.version(t), canvasDoc(readingCanvas))), http.StatusOK)
	check("save", saved)
	check("item", read(w.item))
	check("version", read(w.item+"/document/versions/"+saved.Document.VersionID))

	w.save(t, canvasText("other"))
	decodeAs[readingDetail](t, do(w.h, autosaveContent(w.item, w.cookie, w.version(t), canvasDoc(readingCanvas))), http.StatusOK)
	check("editing session", read(w.item))
}
