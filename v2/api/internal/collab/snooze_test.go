package collab_test

import (
	"errors"
	"testing"
	"time"

	"github.com/palemo/palemo/v2/api/internal/collab"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
)

func mustZone(t *testing.T, name string) *time.Location {
	t.Helper()
	loc, err := time.LoadLocation(name)
	if err != nil {
		t.Fatal(err)
	}
	return loc
}

func TestSnoozeUntilPresets(t *testing.T) {
	t.Parallel()
	jkt := mustZone(t, "Asia/Jakarta")
	ny := mustZone(t, "America/New_York")
	at := func(loc *time.Location, y int, m time.Month, d, h, mi int) time.Time {
		return time.Date(y, m, d, h, mi, 0, 0, loc)
	}
	cases := []struct {
		name   string
		loc    *time.Location
		now    time.Time
		preset string
		want   time.Time
	}{
		{"one hour keeps minutes", jkt, at(jkt, 2026, 12, 17, 10, 30).Add(42 * time.Second), collab.SnoozeOneHour, at(jkt, 2026, 12, 17, 11, 30)},
		{"one hour crosses midnight without the night rule", jkt, at(jkt, 2026, 12, 17, 23, 30), collab.SnoozeOneHour, at(jkt, 2026, 12, 18, 0, 30)},
		{"three hours", jkt, at(jkt, 2026, 12, 17, 20, 15), collab.SnoozeThreeHours, at(jkt, 2026, 12, 17, 23, 15)},
		{"one day keeps the clock time", jkt, at(jkt, 2026, 12, 17, 10, 30), collab.SnoozeOneDay, at(jkt, 2026, 12, 18, 10, 30)},
		{"three days", jkt, at(jkt, 2026, 12, 30, 14, 0), collab.SnoozeThreeDays, at(jkt, 2027, 1, 2, 14, 0)},
		{"one week", jkt, at(jkt, 2026, 12, 17, 8, 5), collab.SnoozeOneWeek, at(jkt, 2026, 12, 24, 8, 5)},
		{"22:00 becomes 09:00 of the next day", jkt, at(jkt, 2026, 12, 17, 22, 0), collab.SnoozeOneDay, at(jkt, 2026, 12, 19, 9, 0)},
		{"23:59 becomes 09:00 of the next day", jkt, at(jkt, 2026, 12, 17, 23, 59), collab.SnoozeThreeDays, at(jkt, 2026, 12, 21, 9, 0)},
		{"00:00 becomes 09:00 of the same day", jkt, at(jkt, 2026, 12, 17, 0, 0), collab.SnoozeOneDay, at(jkt, 2026, 12, 18, 9, 0)},
		{"05:59 becomes 09:00 of the same day", jkt, at(jkt, 2026, 12, 17, 5, 59), collab.SnoozeOneWeek, at(jkt, 2026, 12, 24, 9, 0)},
		{"06:00 is kept", jkt, at(jkt, 2026, 12, 17, 6, 0), collab.SnoozeOneDay, at(jkt, 2026, 12, 18, 6, 0)},
		{"21:59 is kept", jkt, at(jkt, 2026, 12, 17, 21, 59), collab.SnoozeOneDay, at(jkt, 2026, 12, 18, 21, 59)},
		{"organization zone, not UTC", jkt, time.Date(2026, 12, 17, 16, 0, 0, 0, time.UTC), collab.SnoozeOneDay, at(jkt, 2026, 12, 19, 9, 0)},
		{"one day over a DST start is a calendar day", ny, at(ny, 2026, 3, 7, 10, 0), collab.SnoozeOneDay, at(ny, 2026, 3, 8, 10, 0)},
		{"one day over a DST end is a calendar day", ny, at(ny, 2026, 10, 31, 10, 0), collab.SnoozeOneDay, at(ny, 2026, 11, 1, 10, 0)},
	}
	for _, c := range cases {
		got, err := collab.SnoozeUntil(c.now, c.loc, collab.SnoozeRequest{Preset: c.preset})
		if err != nil || !got.Equal(c.want) || got.Location() != time.UTC {
			t.Errorf("%s: got %v (%v), want %v", c.name, got, err, c.want.UTC())
		}
	}
	if d := at(ny, 2026, 3, 8, 10, 0).Sub(at(ny, 2026, 3, 7, 10, 0)); d != 23*time.Hour {
		t.Fatalf("DST fixture is not a 23-hour day: %v", d)
	}
}

func fieldCode(err error) (string, string) {
	var v *apperr.ValidationError
	if !errors.As(err, &v) || len(v.Fields) != 1 {
		return "", ""
	}
	return v.Fields[0].Field, v.Fields[0].Code
}

func TestSnoozeUntilExplicitValidation(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, 12, 17, 10, 0, 30, 0, time.UTC)
	jkt := mustZone(t, "Asia/Jakarta")
	ok := now.Add(2*time.Hour + 17*time.Second)
	got, err := collab.SnoozeUntil(now, jkt, collab.SnoozeRequest{Until: &ok})
	if err != nil || !got.Equal(now.Add(2*time.Hour).Truncate(time.Minute)) {
		t.Fatalf("explicit until = %v (%v)", got, err)
	}
	late := time.Date(2026, 12, 18, 23, 30, 0, 0, jkt)
	if got, err := collab.SnoozeUntil(now, jkt, collab.SnoozeRequest{Until: &late}); err != nil || !got.Equal(late) {
		t.Fatalf("explicit 23:30 is stored as sent: %v (%v)", got, err)
	}
	edge := now.AddDate(0, 0, collab.SnoozeMaxDays)
	if _, err := collab.SnoozeUntil(now, jkt, collab.SnoozeRequest{Until: &edge}); err != nil {
		t.Fatalf("366 days = %v", err)
	}
	past, sameMinute, tooFar := now.Add(-time.Minute), now.Add(10*time.Second), edge.Add(time.Minute)
	for name, u := range map[string]time.Time{"past": past, "same minute": sameMinute, "over 366 days": tooFar} {
		if f, c := fieldCode(func() error { _, err := collab.SnoozeUntil(now, jkt, collab.SnoozeRequest{Until: &u}); return err }()); f != "until" || c != "out_of_range" {
			t.Errorf("%s: %s %s", name, f, c)
		}
	}
	if f, c := fieldCode(func() error { _, err := collab.SnoozeUntil(now, jkt, collab.SnoozeRequest{}); return err }()); f != "preset" || c != "required" {
		t.Errorf("neither: %s %s", f, c)
	}
	if f, c := fieldCode(func() error {
		_, err := collab.SnoozeUntil(now, jkt, collab.SnoozeRequest{Preset: collab.SnoozeOneDay, Until: &ok})
		return err
	}()); f != "until" || c != "not_allowed" {
		t.Errorf("both: %s %s", f, c)
	}
	if f, c := fieldCode(func() error {
		_, err := collab.SnoozeUntil(now, jkt, collab.SnoozeRequest{Preset: "two_days"})
		return err
	}()); f != "preset" || c != "not_allowed" {
		t.Errorf("unknown preset: %s %s", f, c)
	}
}
