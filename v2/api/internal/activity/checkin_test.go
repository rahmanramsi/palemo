package activity

import (
	"strconv"

	"testing"

	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
)

func TestCheckinOf(t *testing.T) {
	t.Parallel()
	ck := func(start string, v float64) []byte {
		return []byte(`{"checkin":{"period_start":"` + start + `","value":` + strconv.FormatFloat(v, 'f', -1, 64) + `,"note_bytes":3,"note_sha256":"x"}}`)
	}
	f := func(p *float64) any {
		if p == nil {
			return nil
		}
		return *p
	}
	cases := []struct {
		name          string
		freq          kpiperiod.Frequency
		before, after []byte
		nilOut        bool
		start, label  string // label "" = period nil
		b, a          any
	}{
		{name: "create", freq: kpiperiod.Monthly, after: ck("2027-03-01", 6), start: "2027-03-01", label: "2027-03", a: 6.0},
		{name: "update", freq: kpiperiod.Quarterly, before: ck("2027-04-01", 4), after: ck("2027-04-01", 3.5),
			start: "2027-04-01", label: "2027-Q2", b: 4.0, a: 3.5},
		{name: "delete", freq: kpiperiod.Monthly, before: ck("2027-01-01", 8), start: "2027-01-01", label: "2027-01", b: 8.0},
		{name: "frequency changed", freq: kpiperiod.Quarterly, before: ck("2027-02-01", 8), start: "2027-02-01", b: 8.0},
		{name: "unknown frequency", freq: "", after: ck("2027-02-01", 1), start: "2027-02-01", a: 1.0},
		{name: "recorded frequency wins", freq: kpiperiod.Quarterly,
			before: []byte(`{"checkin":{"period_start":"2027-04-01","value":5,"frequency":"monthly"}}`),
			start:  "2027-04-01", label: "2027-04", b: 5.0},
		{name: "invalid recorded frequency falls back", freq: kpiperiod.Quarterly,
			after: []byte(`{"checkin":{"period_start":"2027-04-01","value":5,"frequency":"weekly"}}`),
			start: "2027-04-01", label: "2027-Q2", a: 5.0},
		{name: "no checkin object", freq: kpiperiod.Monthly, before: []byte(`{"actual":1}`), after: []byte(`{"actual":2}`), nilOut: true},
		{name: "bad date", freq: kpiperiod.Monthly, after: []byte(`{"checkin":{"period_start":"x","value":1}}`), nilOut: true},
	}
	for _, c := range cases {
		got := CheckinOf(c.freq, c.before, c.after)
		if c.nilOut {
			if got != nil {
				t.Errorf("%s: %+v, want nil", c.name, got)
			}
			continue
		}
		if got == nil {
			t.Fatalf("%s: nil", c.name)
		}
		label := ""
		if got.Period != nil {
			label = got.Period.Label
		}
		if got.PeriodStart.Format("2006-01-02") != c.start || label != c.label || f(got.Before) != c.b || f(got.After) != c.a {
			t.Errorf("%s: %s %q %v → %v, want %s %q %v → %v", c.name, got.PeriodStart.Format("2006-01-02"), label,
				f(got.Before), f(got.After), c.start, c.label, c.b, c.a)
		}
	}
}
