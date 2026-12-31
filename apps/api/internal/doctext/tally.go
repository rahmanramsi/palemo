package doctext

import (
	"unicode"
	"unicode/utf8"
)

type Region int

const (
	Main Region = iota
	Notes
	Bands
	regionCount
)

const (
	buckets       = 1 << 16
	unknownSymbol = '\uffff'
)

type regionTally struct {
	letters [buckets]int64
	symbols int64
}

type Tally struct {
	regions [regionCount]*regionTally
	joined  bool
}

func (t *Tally) join() *Tally {
	if t == nil {
		return nil
	}
	out := &regionTally{}
	for _, from := range t.regions {
		if from == nil {
			continue
		}
		for i, n := range from.letters {
			out.letters[i] += n
		}
		out.symbols += from.symbols
	}
	return &Tally{regions: [regionCount]*regionTally{Main: out}, joined: true}
}

func bucketOf(r rune) (int, bool) {
	if r < utf8.RuneSelf {
		if 'A' <= r && r <= 'Z' {
			return int(r + 'a' - 'A'), true
		}
		return int(r), r > ' ' && r != '\u007f'
	}
	if unicode.IsSpace(r) || unicode.IsControl(r) || r == '\u200b' || r == '\ufeff' || r == utf8.RuneError || r == '\ufffe' {
		return 0, false
	}
	return int(unicode.ToLower(unicode.ToUpper(r)) & (buckets - 1)), true
}

func (t *Tally) Add(at Region, text string, times int64) {
	for _, r := range text {
		bucket, shown := bucketOf(r)
		if !shown {
			continue
		}
		if t.regions[at] == nil {
			t.regions[at] = &regionTally{}
		}
		if r == unknownSymbol {
			t.regions[at].symbols += times
			continue
		}
		t.regions[at].letters[bucket] += times
	}
}

func Missing(source, result, omitted *Tally) int64 {
	if result.joined && !source.joined {
		source, omitted = source.join(), omitted.join()
	}
	missing := int64(0)
	for at, from := range source.regions {
		if from == nil {
			continue
		}
		surplus := int64(0)
		for i, n := range from.letters {
			for _, other := range []*Tally{result, omitted} {
				if other != nil && other.regions[at] != nil {
					n -= other.regions[at].letters[i]
				}
			}
			if n > 0 {
				missing += n
			} else {
				surplus -= n
			}
		}
		missing += max(from.symbols-surplus, 0)
	}
	return missing
}

func visibleRunes(text string) int {
	n := 0
	for _, r := range text {
		if _, shown := bucketOf(r); shown {
			n++
		}
	}
	return n
}
