package doctext

import (
	"bytes"
	"encoding/json/jsontext"
	"errors"
	"io"
)

var errRich = errors.New("doctext: not a stored document")

func Rich(data []byte) (*Tally, error) {
	dec := jsontext.NewDecoder(bytes.NewReader(data))
	if dec.PeekKind() != '{' {
		return nil, errRich
	}
	out := &Tally{joined: true}
	name := ""
	for {
		tok, err := dec.ReadToken()
		if errors.Is(err, io.EOF) {
			return out, nil
		}
		if err != nil {
			return nil, err
		}
		if tok.Kind() != '"' {
			continue
		}
		if parent, length := dec.StackIndex(dec.StackDepth()); parent == '{' && length%2 == 1 {
			name = tok.String()
		} else if parent == '{' && name == "text" {
			out.Add(Main, tok.String(), 1)
		}
	}
}
