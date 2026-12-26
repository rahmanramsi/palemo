package knowledge

import (
	"context"

	"github.com/palemo/palemo/v2/api/internal/canvasdoc"
	"github.com/palemo/palemo/v2/api/internal/doctext"
)

type sourceText struct {
	tally    *doctext.Tally
	complete bool
}

func wordText(ctx context.Context, data []byte, omitted canvasdoc.Omitted) sourceText {
	word, err := doctext.ReadWord(ctx, data, omitted.Parts)
	if err != nil {
		return sourceText{}
	}
	return sourceText{tally: word.Text, complete: word.Complete}
}

func countMissingText(losses map[string]int, source sourceText, result, omitted *doctext.Tally) bool {
	if source.tally == nil || !source.complete {
		losses[canvasdoc.LossUnreadPart]++
	}
	if source.tally == nil {
		return false
	}
	missing := doctext.Missing(source.tally, result, omitted)
	if missing > 0 {
		losses[canvasdoc.LossMissingText] = int(missing)
	}
	return source.complete && missing == 0
}

func (t sourceText) shown() *doctext.Tally {
	if t.tally == nil {
		return &doctext.Tally{}
	}
	return t.tally
}
