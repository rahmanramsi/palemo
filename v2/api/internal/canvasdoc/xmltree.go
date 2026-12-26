package canvasdoc

import (
	"bytes"
	"context"
	"encoding/xml"
	"errors"
	"io"
	"math"
	"slices"
	"strconv"
	"strings"

	"github.com/palemo/palemo/v2/api/internal/docx"
)

const (
	maxNodesPerBlock = 400_000
	maxNodesPerPart  = 4_000_000
	maxAttributes    = 64
	maxAttrsPerBlock = 1_000_000
	maxProperties    = 128
	maxNumber        = 1e10
)

var propertyNodes = map[string]bool{"rPr": true, "pPr": true, "tabs": true, "pBdr": true, "tblPr": true, "tblBorders": true, "tblCellMar": true,
	"trPr": true, "tcPr": true, "tcBorders": true, "tcMar": true, "tblStylePr": true, "lvl": true, "sectPr": true, "numPr": true}

var ErrTooComplex = errors.New("canvasdoc: the document has too many elements")

type node struct {
	name     string
	attrs    []xml.Attr
	children []*node
	text     string
	done     bool
}

func (n *node) child(name string) *node {
	if n == nil {
		return nil
	}
	for _, c := range n.children {
		if c.name == name {
			return c
		}
	}
	return nil
}

func (n *node) path(names ...string) *node {
	for _, name := range names {
		n = n.child(name)
	}
	return n
}

func (n *node) attr(local string) string {
	if n == nil {
		return ""
	}
	for _, a := range n.attrs {
		if a.Name.Local == local {
			return a.Value
		}
	}
	return ""
}

func (n *node) val() string { return n.attr("val") }

func (n *node) childVal(name string) string { return n.child(name).val() }

func (n *node) number(local string) (float64, bool) {
	v, err := strconv.ParseFloat(strings.TrimSpace(n.attr(local)), 64)
	if err != nil || math.IsNaN(v) || math.Abs(v) > maxNumber {
		return 0, false
	}
	return v, true
}

func (n *node) find(name string) *node {
	if n == nil {
		return nil
	}
	for _, c := range n.children {
		if c.name == name {
			return c
		}
		if found := c.find(name); found != nil {
			return found
		}
	}
	return nil
}

func (n *node) toggle() toggle {
	switch strings.ToLower(n.val()) {
	case "0", "false", "off", "none":
		return off
	}
	return on
}

func (n *node) flag(name string) *bool {
	c := n.child(name)
	if c == nil {
		return nil
	}
	return new(c.toggle() == on)
}

type treeReader struct {
	ctx    context.Context
	tokens *docx.Tokens
	seen   int
	attrs  int
	silent bool
}

func (r *treeReader) read(start xml.StartElement) (*node, error) {
	budget := maxNodesPerBlock
	r.attrs = 0
	return r.readNode(start, &budget)
}

func (r *treeReader) readNode(start xml.StartElement, budget *int) (*node, error) {
	*budget--
	r.seen++
	r.attrs += min(len(start.Attr), maxAttributes)
	if *budget < 0 || r.seen > maxNodesPerPart || r.attrs > maxAttrsPerBlock {
		return nil, ErrTooComplex
	}
	if r.seen%1024 == 0 && r.ctx.Err() != nil {
		return nil, r.ctx.Err()
	}
	n := &node{name: start.Name.Local, attrs: slices.Clone(start.Attr[:min(len(start.Attr), maxAttributes)])}
	limit := math.MaxInt
	if propertyNodes[n.name] {
		limit = maxProperties
	}
	keepsText := n.name == "t" || n.name == "delText" || n.name == "instrText" || n.name == "posOffset" || n.name == "align"
	outer := r.silent
	r.silent = !writtenNodes[n.name] && (outer || silentNodes[n.name])
	defer func() { r.silent = outer }()
	var text strings.Builder
	for {
		tok, err := r.tokens.Token()
		if err != nil {
			return nil, err
		}
		switch t := tok.(type) {
		case xml.StartElement:
			child, err := r.readNode(t, budget)
			if err != nil {
				return nil, err
			}
			if len(n.children) < limit || child.carries() {
				n.children = append(n.children, child)
			}
		case xml.CharData:
			switch {
			case keepsText && (n.name != "t" || len(n.children) == 0):
				text.Write(t)
			case n.name == "t" || !r.silent && len(bytes.TrimSpace(t)) > 0:
				*budget--
				r.seen++
				n.children = append(n.children, &node{name: strayText, text: string(t)})
			}
		case xml.EndElement:
			n.text = text.String()
			return n, nil
		}
	}
}

func readFailure(err error) error {
	switch {
	case errors.Is(err, ErrTooComplex), errors.Is(err, context.Canceled), errors.Is(err, context.DeadlineExceeded), errors.Is(err, docx.ErrUnsafe):
		return err
	case errors.Is(err, docx.ErrTooDeep), errors.Is(err, docx.ErrTooLarge):
		return ErrTooComplex
	}
	return docx.ErrInvalid
}

func readPart(ctx context.Context, pkg *docx.Package, part string) (*node, error) {
	tokens, err := pkg.Tokens(part)
	if errors.Is(err, docx.ErrNoPart) {
		return nil, nil
	}
	if err != nil {
		return nil, readFailure(err)
	}
	defer tokens.Close()
	r := &treeReader{ctx: ctx, tokens: tokens}
	for {
		tok, err := tokens.Token()
		if errors.Is(err, io.EOF) {
			return nil, nil
		}
		if err != nil {
			return nil, readFailure(err)
		}
		if start, ok := tok.(xml.StartElement); ok {
			root, err := r.read(start)
			if err != nil {
				return nil, readFailure(err)
			}
			return root, nil
		}
	}
}

func (n *node) outermost(name string) []*node {
	var out []*node
	for _, c := range n.childrenOrNone() {
		if c.name == name {
			out = append(out, c)
			continue
		}
		out = append(out, c.outermost(name)...)
	}
	return out
}
