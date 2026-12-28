package personalscore

import (
	"slices"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
)

type periods struct {
	aggregation   kpiperiod.Aggregation
	filled        int
	endedEmpty    int
	closedEmpty   int
	lastEndedGap  bool
	lastClosedGap bool
}

func periodsOf(a kpiperiod.Aggregation, f kpiperiod.Frequency, year int, today, trackedFrom time.Time, filled []time.Time) periods {
	out := periods{aggregation: a, filled: len(filled)}
	for _, p := range kpiperiod.Periods(f, year) {
		if slices.ContainsFunc(filled, p.Start.Equal) {
			out.lastEndedGap, out.lastClosedGap = false, false
			continue
		}
		if stillRunning := !p.End.Before(today); stillRunning || p.Start.Before(trackedFrom) {
			continue
		}
		out.endedEmpty++
		out.lastEndedGap = true
		if !kpiperiod.OpenForActuals(f, year, p, today) {
			out.closedEmpty++
			out.lastClosedGap = true
		}
	}
	return out
}

func (p periods) zero(endedAsClosed bool) int {
	n, lastEmpty := p.closedEmpty, p.lastClosedGap
	if endedAsClosed {
		n, lastEmpty = p.endedEmpty, p.lastEndedGap
	}
	switch {
	case p.aggregation == kpiperiod.Average:
		return n
	case p.aggregation == kpiperiod.Latest && lastEmpty:
		return 1
	}
	return 0
}

func (p periods) counted(zero int) int {
	if p.aggregation == kpiperiod.Latest && zero > 0 {
		return 0
	}
	return p.filled
}

func mergedPICs(active, former []uuid.UUID) []uuid.UUID {
	out := slices.Clone(active)
	for _, id := range former {
		if !slices.Contains(out, id) {
			out = append(out, id)
		}
	}
	return out
}

func mayOpenKPI(p authz.Principal, division uuid.UUID, pics []uuid.UUID) bool {
	return p.CanReadDivision(division) || slices.Contains(pics, p.UserID)
}
