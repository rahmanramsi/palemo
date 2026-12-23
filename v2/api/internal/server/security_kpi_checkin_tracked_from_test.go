package server_test

import (
	"net/http"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/progress"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type kpiTrackedFromJSON struct {
	kpiJSON
	CheckinTrackedFrom *string `json:"checkin_tracked_from"`
}

func TestPeriodsEndingBeforeKpiCreationInOrganizationTimeZoneAreNeverDueOrOverdue(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	deps := f.deps()
	deps.Now = func() time.Time { return time.Date(2027, time.July, 20, 10, 0, 0, 0, progress.Location) }
	h := f.handler(t, handlers.New(deps), server.Options{})

	div := f.seedDivision(t, f.tenant, "Ops")
	pic := f.addUser(t, f.tenant, "pic@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "Team", pic)
	picCookie := f.login(t, pic)
	obj := f.seedObjective(t, f.tenant, div, f.admin, 2027, "Grow")
	seedCreatedAt := func(createdAt string) uuid.UUID {
		id := f.seedCheckinKPI(t, f.tenant, div, obj, f.admin, &pic)
		f.exec(t, f.tenant, `UPDATE kpis SET created_at = $2::timestamptz WHERE id = $1`, id, createdAt)
		return id
	}
	createdJulyFirstJakartaJuneThirtiethUTC := seedCreatedAt("2027-07-01T00:30:00+07:00")
	createdLastDayOfJune := seedCreatedAt("2027-06-30T12:00:00+07:00")
	createdBeforeObjectiveYear := seedCreatedAt("2026-11-03T09:00:00+07:00")
	createdJulyFirstAndBackfilled := seedCreatedAt("2027-07-01T08:00:00+07:00")

	mustStatus(t, do(h, idemReq(http.MethodPost, "/api/v1/kpis/"+createdJulyFirstAndBackfilled.String()+"/checkins", picCookie,
		`{"period_start":"2027-03-01","value":4}`)), http.StatusCreated)

	get := func(id uuid.UUID) kpiTrackedFromJSON {
		return decodeJSON[kpiTrackedFromJSON](t, do(h, req(http.MethodGet, "/api/v1/kpis/"+id.String(), f.cookie, "")), http.StatusOK)
	}
	for _, c := range []struct {
		name        string
		id          uuid.UUID
		overdue     bool
		missing     int
		trackedFrom string
	}{
		{"created 00:30 Jakarta on Jul 1", createdJulyFirstJakartaJuneThirtiethUTC, false, 0, "2027-07-01"},
		{"created on the last day of June", createdLastDayOfJune, true, 1, "2027-06-01"},
		{"created before the objective year", createdBeforeObjectiveYear, true, 6, "2027-01-01"},
		{"created Jul 1 with a manual March value", createdJulyFirstAndBackfilled, false, 0, "2027-07-01"},
	} {
		k := get(c.id)
		if k.CheckinOverdue != c.overdue || k.NeedsCheckin != c.overdue || k.CheckinDue || k.MissingCheckinCount != c.missing {
			t.Errorf("%s: overdue=%v needs=%v due=%v missing=%d, want overdue/needs=%v missing=%d",
				c.name, k.CheckinOverdue, k.NeedsCheckin, k.CheckinDue, k.MissingCheckinCount, c.overdue, c.missing)
		}
		if k.CheckinTrackedFrom == nil || *k.CheckinTrackedFrom != c.trackedFrom {
			t.Errorf("%s: checkin_tracked_from = %v, want %s", c.name, k.CheckinTrackedFrom, c.trackedFrom)
		}
		if !c.overdue && k.DuePeriodStart != nil {
			t.Errorf("%s: due_period_start = %s, want null", c.name, *k.DuePeriodStart)
		}
	}

	needing := kpiListIDs(t, do(h, req(http.MethodGet, "/api/v1/kpis?division_id="+div.String()+"&needs_checkin=true", f.cookie, "")))
	slices.Sort(needing)
	want := []string{createdLastDayOfJune.String(), createdBeforeObjectiveYear.String()}
	slices.Sort(want)
	if !slices.Equal(needing, want) {
		t.Errorf("needs_checkin=true = %v, want %v", needing, want)
	}
	myWork := kpiListIDs(t, do(h, req(http.MethodGet, "/api/v1/kpis?division_id="+div.String()+"&pic_id=me&needs_checkin=true", picCookie, "")))
	slices.Sort(myWork)
	if !slices.Equal(myWork, want) {
		t.Errorf("PIC needs_checkin=true = %v, want %v", myWork, want)
	}
	notNeeding := kpiListIDs(t, do(h, req(http.MethodGet, "/api/v1/kpis?division_id="+div.String()+"&needs_checkin=false", f.cookie, "")))
	if !slices.Contains(notNeeding, createdJulyFirstJakartaJuneThirtiethUTC.String()) || !slices.Contains(notNeeding, createdJulyFirstAndBackfilled.String()) {
		t.Errorf("needs_checkin=false = %v", notNeeding)
	}

	dd := decodeJSON[struct {
		KpisNeedingCheckin int `json:"kpis_needing_checkin"`
		KpisCheckinOverdue int `json:"kpis_checkin_overdue"`
	}](t, do(h, req(http.MethodGet, "/api/v1/dashboard/divisions/"+div.String()+"?year=2027", f.cookie, "")), http.StatusOK)
	if dd.KpisNeedingCheckin != 2 || dd.KpisCheckinOverdue != 2 {
		t.Errorf("dashboard division needing=%d overdue=%d, want 2/2", dd.KpisNeedingCheckin, dd.KpisCheckinOverdue)
	}
}
