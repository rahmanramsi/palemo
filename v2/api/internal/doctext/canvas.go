package doctext

import (
	"bytes"
	"encoding/json/jsontext"
	"errors"
)

var (
	errCanvas = errors.New("doctext: not a canvas document")

	bandNames = map[string]bool{"header": true, "headerFirst": true, "headerEven": true, "footer": true, "footerFirst": true, "footerEven": true}
	noteNames = map[string]bool{"footnotes": true, "endnotes": true}
	listNames = map[string]bool{"value": true, "valueList": true, "trList": true, "tdList": true}
	unwritten = map[string]bool{"image": true, "tab": true, "lineBreak": true, "pageBreak": true, "sectionBreak": true, "separator": true, "noteRef": true}
)

type canvasReader struct {
	dec   *jsontext.Decoder
	tally *Tally
	refs  map[string]bool
	at    Region
}

func Canvas(data []byte) (*Tally, error) {
	r := &canvasReader{tally: &Tally{}, refs: map[string]bool{}}
	hasNotes := false
	err := r.data(data, func(name string) error {
		switch {
		case name == "main":
			r.at = Main
			return r.list()
		case bandNames[name]:
			r.at = Bands
			return r.list()
		case noteNames[name]:
			hasNotes = true
		}
		return r.dec.SkipValue()
	})
	if err != nil || !hasNotes || len(r.refs) == 0 {
		return r.tally, err
	}
	referenced := r.refs
	r.at = Notes
	err = r.data(data, func(name string) error {
		if !noteNames[name] {
			return r.dec.SkipValue()
		}
		return r.object(func(id string) error {
			if !referenced[id] {
				return r.dec.SkipValue()
			}
			return r.list()
		})
	})
	return r.tally, err
}

func (r *canvasReader) data(raw []byte, part func(name string) error) error {
	r.dec = jsontext.NewDecoder(bytes.NewReader(raw))
	return r.object(func(name string) error {
		if name != "data" {
			return r.dec.SkipValue()
		}
		return r.object(part)
	})
}

func (r *canvasReader) object(member func(name string) error) error {
	if r.dec.PeekKind() != '{' {
		return errCanvas
	}
	if _, err := r.dec.ReadToken(); err != nil {
		return err
	}
	for r.dec.PeekKind() != '}' {
		name, err := r.dec.ReadToken()
		if err != nil {
			return err
		}
		if err := member(name.String()); err != nil {
			return err
		}
	}
	_, err := r.dec.ReadToken()
	return err
}

func (r *canvasReader) list() error {
	if r.dec.PeekKind() != '[' {
		return r.dec.SkipValue()
	}
	if _, err := r.dec.ReadToken(); err != nil {
		return err
	}
	for r.dec.PeekKind() != ']' {
		if err := r.element(); err != nil {
			return err
		}
	}
	_, err := r.dec.ReadToken()
	return err
}

func (r *canvasReader) element() error {
	var kind, value, note string
	pageNumber := false
	err := r.object(func(name string) error {
		if r.dec.PeekKind() != '"' {
			if listNames[name] {
				return r.list()
			}
			return r.dec.SkipValue()
		}
		tok, err := r.dec.ReadToken()
		if err != nil {
			return err
		}
		switch name {
		case "type":
			kind = tok.String()
		case "value":
			value = tok.String()
		case "noteId":
			note = tok.String()
		case "pageNumberKind":
			pageNumber = tok.String() != ""
		}
		return nil
	})
	if kind == "noteRef" && r.at == Main {
		r.refs[note] = true
	}
	if !unwritten[kind] && !pageNumber {
		r.tally.Add(r.at, value, 1)
	}
	return err
}
