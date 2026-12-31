package richdoc

import (
	"slices"
	"strings"
)

const (
	documentDepth  = 1
	noteDepth      = 3
	cellDepth      = 4
	depthForBlocks = 3
	indentSlack    = 40
)

type tail int

const (
	tailOther tail = iota
	tailQuote
	tailCode
)

type frame struct {
	quote  bool
	list   *listUse
	next   int
	left   float64
	mark   string
	depth  int
	blocks []Node
	items  []Node
	tail   tail
	code   strings.Builder
}

type flow struct {
	frames []frame
}

func newFlow(depth int) flow { return flow{frames: []frame{{depth: depth}}} }

func (f *flow) top() *frame { return &f.frames[len(f.frames)-1] }

func (f *flow) canOpen(levels int) bool {
	return f.top().depth+levels+depthForBlocks <= MaxDepth
}

func (f *frame) settle() {
	if f.tail == tailCode && f.code.Len() > 0 {
		f.blocks[len(f.blocks)-1].Content = []Node{{Type: TypeText, Text: f.code.String()}}
	}
	f.code, f.tail = strings.Builder{}, tailOther
}

func (f *flow) add(n Node) {
	top := f.top()
	top.settle()
	top.blocks = append(top.blocks, n)
}

func (f *flow) addQuoted(n Node) {
	top := f.top()
	if top.tail != tailQuote {
		f.add(Node{Type: TypeBlockquote})
		top.tail = tailQuote
	}
	at := &top.blocks[len(top.blocks)-1]
	at.Content = append(at.Content, n)
}

func (f *flow) addCode(line string) {
	top := f.top()
	if top.tail == tailCode {
		top.code.WriteByte('\n')
	} else {
		f.add(Node{Type: TypeCodeBlock})
		top.tail = tailCode
	}
	top.code.WriteString(line)
}

func (f *flow) close() {
	last := len(f.frames) - 1
	f.frames[last].settle()
	done := f.frames[last]
	f.frames = f.frames[:last]
	switch {
	case done.list != nil:
		n := Node{Type: TypeBulletList, Content: append(done.items, Node{Type: TypeListItem, Content: done.blocks})}
		if done.list.ordered {
			n.Type = TypeOrderedList
			if start := done.list.number; start != 1 || done.list.numbering != "" {
				n.Attrs = &Attrs{Numbering: done.list.numbering}
				if start != 1 {
					n.Attrs.Start = &start
				}
			}
		}
		f.add(n)
	case len(done.blocks) > 0:
		f.add(Node{Type: TypeBlockquote, Content: done.blocks})
	}
}

func (f *flow) closeLists() {
	for f.top().list != nil {
		f.close()
	}
}

func (f *flow) keepLevel(level int) {
	for f.top().list != nil && f.top().list.level > level {
		f.close()
	}
}

func (f *flow) keepIndented(left float64) {
	for at := len(f.frames) - 1; at > 0 && f.frames[at].list != nil; at-- {
		if indent := f.frames[at].left; indent > 0 && left >= indent-indentSlack {
			for len(f.frames)-1 > at {
				f.close()
			}
			return
		}
	}
	f.closeLists()
}

func (f *flow) openItem(use listUse, left float64) bool {
	f.keepLevel(use.level)
	top := f.top()
	if top.list != nil && top.list.level == use.level {
		if top.list.list == use.list && top.list.ordered == use.ordered && top.list.numbering == use.numbering && (!use.ordered || use.number == top.next) {
			top.settle()
			top.items = append(top.items, Node{Type: TypeListItem, Content: top.blocks})
			top.blocks, top.next = nil, use.number+1
			return true
		}
		f.close()
	}
	if !f.canOpen(2) {
		return false
	}
	f.frames = append(f.frames, frame{list: &use, next: use.number + 1, left: left, depth: f.top().depth + 2})
	return true
}

func (f *flow) openQuote(mark string, level int) {
	if level == 0 {
		f.closeLists()
	} else {
		f.keepLevel(level - 1)
	}
	if f.canOpen(1) {
		f.frames = append(f.frames, frame{quote: true, mark: mark, depth: f.top().depth + 1})
	}
}

func (f *flow) closeQuote(mark string) {
	if !slices.ContainsFunc(f.frames, func(at frame) bool { return at.quote && at.mark == mark }) {
		return
	}
	for {
		top := f.top()
		done := top.quote && top.mark == mark
		f.close()
		if done {
			return
		}
	}
}

func (f *flow) finish() []Node {
	for len(f.frames) > 1 {
		f.close()
	}
	f.frames[0].settle()
	if len(f.frames[0].blocks) == 0 {
		return []Node{{Type: TypeParagraph}}
	}
	return f.frames[0].blocks
}
