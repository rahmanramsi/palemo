package progress_test

import (
	"math"
	"testing"
	"time"

	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

type outcomeCase struct {
	name           string
	status         string
	finish, passed *time.Time
	completed      *time.Time
	year           int
	want           progress.ProjectOutcome
}

func day(y int, m time.Month, d int) *time.Time {
	v := progress.Date(y, m, d)
	return &v
}

var outcomeToday = progress.Date(2026, time.July, 1)

func outcomeCases() []outcomeCase {
	jakarta := time.FixedZone("WIB", 7*3600)
	beforeMidnight := progress.DateOf(time.Date(2026, time.June, 10, 16, 59, 59, 0, time.UTC), jakarta)
	atMidnight := progress.DateOf(time.Date(2026, time.June, 10, 17, 0, 0, 0, time.UTC), jakarta)
	return []outcomeCase{
		{"active, not due yet", "active", day(2026, 7, 2), nil, nil, 2026, progress.ProjectNotCounted},
		{"active, due today", "active", day(2026, 7, 1), nil, nil, 2026, progress.ProjectNotCounted},
		{"active, due yesterday", "active", day(2026, 6, 30), nil, nil, 2026, progress.ProjectLate},
		{"completed early, due later", "completed", day(2026, 12, 31), nil, day(2026, 6, 1), 2026, progress.ProjectOnTime},
		{"completed on the due date", "completed", day(2026, 6, 10), nil, day(2026, 6, 10), 2026, progress.ProjectOnTime},
		{"completed one day late", "completed", day(2026, 6, 10), nil, day(2026, 6, 11), 2026, progress.ProjectLate},
		{"completed just before midnight", "completed", day(2026, 6, 10), nil, &beforeMidnight, 2026, progress.ProjectOnTime},
		{"completed at midnight", "completed", day(2026, 6, 10), nil, &atMidnight, 2026, progress.ProjectLate},
		{"cancelled past due", "cancelled", day(2026, 6, 10), nil, nil, 2026, progress.ProjectNotCounted},
		{"no due date", "active", nil, nil, nil, 2026, progress.ProjectNotCounted},
		{"completed without a due date", "completed", nil, nil, day(2026, 6, 1), 2026, progress.ProjectNotCounted},
		{"due in another year", "completed", day(2025, 12, 31), nil, day(2025, 12, 1), 2026, progress.ProjectNotCounted},
		{"due 31 December, completed 1 January", "completed", day(2025, 12, 31), nil, day(2026, 1, 1), 2025, progress.ProjectLate},
		{"the same project in the next year", "completed", day(2025, 12, 31), nil, day(2026, 1, 1), 2026, progress.ProjectNotCounted},
		{"due next year, completed this year", "completed", day(2027, 1, 31), nil, day(2026, 6, 1), 2027, progress.ProjectOnTime},
		{"reopened after the due date", "active", day(2026, 6, 10), nil, nil, 2026, progress.ProjectLate},
		{"moved after it passed, still running", "active", day(2026, 9, 1), day(2026, 6, 10), nil, 2026, progress.ProjectLate},
		{"moved after it passed, done by the new date", "completed", day(2026, 9, 1), day(2026, 6, 10), day(2026, 6, 20), 2026, progress.ProjectLate},
		{"moved after completion on time", "completed", day(2026, 9, 1), day(2026, 6, 10), day(2026, 6, 9), 2026, progress.ProjectOnTime},
		{"moved into the next year counts in the passed year", "active", day(2026, 9, 1), day(2025, 12, 20), nil, 2025, progress.ProjectLate},
		{"moved into the next year is absent there", "active", day(2026, 9, 1), day(2025, 12, 20), nil, 2026, progress.ProjectNotCounted},
	}
}

func TestProjectOutcomeGoAndSQL(t *testing.T) {
	t.Parallel()
	d := testdb.New(t)
	for _, c := range outcomeCases() {
		t.Run(c.name, func(t *testing.T) {
			deadline := progress.ProjectDeadline{Finish: c.finish, PassedFinish: c.passed}
			if got := progress.ProjectOutcomeOf(c.status, deadline, c.completed, c.year, outcomeToday); got != c.want {
				t.Errorf("go = %q, want %q", got, c.want)
			}
			var got *string
			if err := d.App.QueryRow(t.Context(), `SELECT progress_project_outcome($1, $2::date, $3::date, $4::date, $5, $6::date)`,
				c.status, c.finish, c.passed, c.completed, c.year, outcomeToday).Scan(&got); err != nil {
				t.Fatal(err)
			}
			sql := progress.ProjectNotCounted
			if got != nil {
				sql = progress.ProjectOutcome(*got)
			}
			if sql != c.want {
				t.Errorf("sql = %q, want %q", sql, c.want)
			}
		})
	}
}

func TestProjectFinishPassedGoAndSQL(t *testing.T) {
	t.Parallel()
	d := testdb.New(t)
	today := progress.Date(2026, time.December, 10)
	for _, c := range []struct {
		name        string
		finish, set *time.Time
		want        bool
	}{
		{"due tomorrow", day(2026, 12, 11), day(2026, 11, 1), false},
		{"due today", day(2026, 12, 10), day(2026, 11, 1), false},
		{"due yesterday", day(2026, 12, 9), day(2026, 11, 1), true},
		{"due yesterday, chosen yesterday", day(2026, 12, 9), day(2026, 12, 9), true},
		{"past date chosen today", day(2026, 12, 2), day(2026, 12, 10), false},
		{"past date chosen yesterday", day(2026, 12, 2), day(2026, 12, 9), true},
	} {
		t.Run(c.name, func(t *testing.T) {
			deadline := progress.ProjectDeadline{Finish: c.finish, SetOn: *c.set}
			if got := deadline.FinishPassed(today); got != c.want {
				t.Errorf("go = %v, want %v", got, c.want)
			}
			var got bool
			if err := d.App.QueryRow(t.Context(), `SELECT progress_project_finish_passed($1::date, $2::date, $3::date)`,
				c.finish, c.set, today).Scan(&got); err != nil {
				t.Fatal(err)
			}
			if got != c.want {
				t.Errorf("sql = %v, want %v", got, c.want)
			}
		})
	}
}

func TestDivisionScore(t *testing.T) {
	t.Parallel()
	f := func(v float64) *float64 { return &v }
	for _, c := range []struct {
		name            string
		average         *float64
		onTime, counted int
		want            *float64
	}{
		{"no projects", f(78), 0, 0, f(78)},
		{"six of eight", f(71), 6, 8, f(86)},
		{"all on time at the KPI cap", f(progress.AchievementCapPercent), 3, 3, f(140)},
		{"none on time never lowers the score", f(71), 0, 4, f(71)},
		{"no measured KPI", nil, 3, 3, nil},
		{"zero achievement", f(0), 1, 2, f(10)},
	} {
		got := progress.DivisionScore(c.average, c.onTime, c.counted)
		if (got == nil) != (c.want == nil) || (got != nil && math.Abs(*got-*c.want) > 1e-9) {
			t.Errorf("%s: got %v, want %v", c.name, got, c.want)
		}
	}
}
