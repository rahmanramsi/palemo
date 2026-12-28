package tasks

import (
	"testing"
	"time"
)

func day(s string) time.Time {
	d, err := time.Parse(time.DateOnly, s)
	if err != nil {
		panic(err)
	}
	return d
}

func ptrDay(s string) *time.Time {
	d := day(s)
	return &d
}

func TestRuleMonthlyEndOfFebruary(t *testing.T) {
	r := Rule{Frequency: FrequencyMonthly, MonthDay: 31, Start: day("2027-01-01")}
	cases := []struct{ today, want string }{
		{"2027-02-28", "2027-02-28"},
		{"2027-03-01", "2027-02-28"},
		{"2027-03-31", "2027-03-31"},
		{"2027-04-30", "2027-04-30"},
	}
	for _, c := range cases {
		got, ok := r.Due(day(c.today), nil)
		if !ok || !got.Equal(day(c.want)) {
			t.Errorf("Due(%s) = %v %v, want %s", c.today, got, ok, c.want)
		}
	}
	leap := Rule{Frequency: FrequencyMonthly, MonthDay: 30, Start: day("2028-01-01")}
	if got, ok := leap.Due(day("2028-02-29"), nil); !ok || !got.Equal(day("2028-02-29")) {
		t.Errorf("leap year: got %v %v", got, ok)
	}
	if _, ok := leap.Due(day("2028-02-28"), ptrDay("2028-01-30")); ok {
		t.Error("2028-02-28 is not the last day of February 2028")
	}
	if got, ok := r.Next(day("2027-02-01")); !ok || !got.Equal(day("2027-02-28")) {
		t.Errorf("Next = %v %v", got, ok)
	}
}

func TestRuleWeeklyAndWeekendShift(t *testing.T) {
	weekly := Rule{Frequency: FrequencyWeekly, Weekdays: []int{1, 3}, Start: day("2026-12-14")}
	if got, ok := weekly.Due(day("2026-12-18"), nil); !ok || !got.Equal(day("2026-12-16")) {
		t.Errorf("weekly Due = %v %v", got, ok)
	}
	if got, ok := weekly.Next(day("2026-12-17")); !ok || !got.Equal(day("2026-12-21")) {
		t.Errorf("weekly Next = %v %v", got, ok)
	}
	daily := Rule{Frequency: FrequencyDaily, NonWorkingDay: NonWorkingDayNext, Start: day("2026-12-18")}
	if got, ok := daily.Due(day("2026-12-19"), ptrDay("2026-12-18")); ok {
		t.Errorf("Saturday must not create an occurrence: %v", got)
	}
	if got, ok := daily.Due(day("2026-12-21"), ptrDay("2026-12-18")); !ok || !got.Equal(day("2026-12-21")) {
		t.Errorf("Monday = %v %v", got, ok)
	}
	monthly := Rule{Frequency: FrequencyMonthly, MonthDay: 1, NonWorkingDay: NonWorkingDayNext, Start: day("2027-05-01")}
	if got, ok := monthly.Next(day("2027-05-01")); !ok || !got.Equal(day("2027-05-03")) {
		t.Errorf("1 May 2027 is a Saturday, want Monday 3 May: %v %v", got, ok)
	}
}

func TestRuleCatchUpCreatesOnlyLatest(t *testing.T) {
	r := Rule{Frequency: FrequencyDaily, Start: day("2026-12-01")}
	got, ok := r.Due(day("2026-12-16"), ptrDay("2026-12-10"))
	if !ok || !got.Equal(day("2026-12-16")) {
		t.Errorf("got %v %v", got, ok)
	}
	if _, ok := r.Due(day("2026-12-16"), ptrDay("2026-12-16")); ok {
		t.Error("today already created")
	}
}

func TestRuleEndDateAndStart(t *testing.T) {
	r := Rule{Frequency: FrequencyDaily, Start: day("2026-12-20"), End: ptrDay("2026-12-22")}
	if _, ok := r.Due(day("2026-12-19"), nil); ok {
		t.Error("before start")
	}
	if _, ok := r.Next(day("2026-12-23")); ok {
		t.Error("after end")
	}
	shifted := Rule{Frequency: FrequencyWeekly, Weekdays: []int{6}, NonWorkingDay: NonWorkingDayNext,
		Start: day("2026-12-14"), End: ptrDay("2026-12-20")}
	if _, ok := shifted.Next(day("2026-12-14")); ok {
		t.Error("Saturday 19 moves to Monday 21, after the end date")
	}
}

func TestLocalDateTimeZoneBoundary(t *testing.T) {
	jakarta, _ := time.LoadLocation("Asia/Jakarta")
	jayapura, _ := time.LoadLocation("Asia/Jayapura")
	now := time.Date(2026, 12, 16, 15, 30, 0, 0, time.UTC)
	if got := LocalDate(now, jakarta); !got.Equal(day("2026-12-16")) {
		t.Errorf("Jakarta = %v", got)
	}
	if got := LocalDate(now, jayapura); !got.Equal(day("2026-12-17")) {
		t.Errorf("Jayapura = %v", got)
	}
}
