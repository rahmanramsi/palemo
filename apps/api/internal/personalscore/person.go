package personalscore

import (
	"context"
	"errors"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/audit"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/intconv"
	"github.com/palemo/palemo/api/internal/progress"
)

type OtherDivisions struct {
	KPIs           int
	KPIAverage     *float64
	MissingPeriods int
	Projects       int
	ProjectsOnTime int
}

type Check struct {
	Division  Ref
	Note      *string
	CheckedBy Ref
	CheckedAt time.Time
}

type SetPreview struct {
	Fingerprint  string
	KPIAverage   float64
	Score        float64
	UnfilledKPIs int
	ZeroPeriods  int
}

type Person struct {
	Person           Ref
	Year             int
	AsOf             time.Time
	EntryClosed      bool
	KPIAverage       *float64
	ProjectPoints    float64
	CalculatedScore  *float64
	Score            *float64
	AdjustmentReason *string
	SetBy            *Ref
	SetAt            *time.Time
	SelfSet          bool
	MissingPeriods   int
	KPIs             []KPI
	Projects         []Project
	OtherDivisions   *OtherDivisions
	Checks           []Check
	IfSet            *SetPreview
	CanUnlock        bool
	CanCheckIn       []Ref
}

type subject struct {
	Ref
	divisions  []uuid.UUID
	supervised []uuid.UUID
	self       bool
}

func loadSubject(ctx context.Context, qs *q.Queries, c clock, userID uuid.UUID, year int) (subject, error) {
	p := c.p
	r, err := qs.GetPersonalScorePerson(ctx, q.GetPersonalScorePersonParams{TenantID: p.TenantID, UserID: userID, Year: intconv.SaturateInt16(year),
		Tz: p.Loc().String(), Today: pgDate(c.today)})
	if err != nil {
		return subject{}, notFoundIfNoRows(err)
	}
	sub := subject{Ref: Ref{r.ID, r.DisplayName}, divisions: r.DivisionIds, self: r.ID == p.UserID}
	for _, d := range r.DivisionIds {
		if p.Supervises(d) {
			sub.supervised = append(sub.supervised, d)
		}
	}
	return sub, nil
}

func (s *Service) GetPerson(ctx context.Context, userID uuid.UUID, year *int32) (Person, error) {
	c, err := s.clock(ctx)
	if err != nil {
		return Person{}, err
	}
	y, err := c.yearOf(year)
	if err != nil {
		return Person{}, err
	}
	var out Person
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		qs := q.New(tx)
		sub, err := loadSubject(ctx, qs, c, userID, y)
		if err != nil {
			return err
		}
		if err := authz.Require(ctx, authz.ActionPersonalScoreRead,
			authz.Resource{UserID: sub.ID, SupervisedPerson: len(sub.supervised) > 0}); err != nil {
			return err
		}
		out, err = person(ctx, qs, c, sub, y)
		return err
	})
	return out, err
}

func person(ctx context.Context, qs *q.Queries, c clock, sub subject, year int) (Person, error) {
	out := Person{Person: sub.Ref, Year: year, AsOf: c.today, EntryClosed: c.entryClosed(year), Checks: []Check{}, CanCheckIn: []Ref{}}
	mayUnlock := authz.Can(c.p, authz.ActionPersonalScoreSet, authz.Resource{UserID: sub.ID})
	onlySetter, err := isOnlySetter(ctx, qs, c.p, sub)
	if err != nil {
		return Person{}, err
	}
	maySet := authz.Can(c.p, authz.ActionPersonalScoreSet, authz.Resource{UserID: sub.ID, OnlyScoreSetter: onlySetter})
	rows, err := loadYearRows(ctx, qs, c, sub.ID, year)
	if err != nil {
		return Person{}, err
	}
	seesEverything := sub.self || c.p.SeesAllDivisions()
	if !seesEverything {
		sub.supervised = rows.divisionsWithCountedWork(sub.ID, sub.supervised)
		if len(sub.supervised) == 0 {
			return Person{}, apperr.ErrNotFound
		}
	}
	if l := rows.locked; l != nil {
		out.KPIAverage, out.ProjectPoints, out.CalculatedScore, out.Score = &l.KPIAverage, l.ProjectPoints, &l.CalculatedScore, &l.FinalScore
		out.AdjustmentReason, out.SetBy, out.SetAt, out.MissingPeriods = l.AdjustmentReason, &l.SetBy, &l.SetAt, l.MissingPeriods
		out.SelfSet, out.CanUnlock = l.SelfSet, mayUnlock
		out.KPIs, out.Projects = rows.kpis, rows.projects
	} else {
		calc := calculate(sub.ID, rows.kpis, rows.projects, out.EntryClosed)
		out.KPIAverage, out.ProjectPoints, out.CalculatedScore, out.Score = calc.KPIAverage, calc.ProjectPoints, calc.Score, calc.Score
		out.MissingPeriods, out.KPIs, out.Projects = calc.MissingPeriods, calc.KPIs, calc.Projects
		if final := calculate(sub.ID, rows.kpis, rows.projects, true); maySet && c.settable(year) && final.Score != nil {
			out.IfSet = &SetPreview{Fingerprint: final.Fingerprint(), KPIAverage: *final.KPIAverage, Score: *final.Score,
				UnfilledKPIs: final.UnfilledKPIs, ZeroPeriods: final.ZeroPeriods}
		}
	}
	if !seesEverything {
		out.summarizeOtherDivisions(sub.supervised)
	}
	checks, err := qs.ListPersonalScoreChecks(ctx, q.ListPersonalScoreChecksParams{TenantID: c.p.TenantID, UserID: sub.ID,
		Year: intconv.SaturateInt16(year)})
	if err != nil {
		return Person{}, err
	}
	for _, r := range checks {
		if seesEverything || slices.Contains(sub.supervised, r.DivisionID) {
			out.Checks = append(out.Checks, Check{Division: Ref{r.DivisionID, r.DivisionName}, Note: textPtr(r.Note),
				CheckedBy: Ref{r.CheckedBy, r.CheckedByName}, CheckedAt: r.CheckedAt.Time})
		}
	}
	if out.SetAt == nil && !sub.self {
		out.CanCheckIn, err = checkableDivisions(ctx, qs, c.p, sub)
	}
	return out, err
}

func checkableDivisions(ctx context.Context, qs *q.Queries, p authz.Principal, sub subject) ([]Ref, error) {
	out := []Ref{}
	if len(sub.supervised) == 0 {
		return out, nil
	}
	rows, err := qs.RefDivisions(ctx, q.RefDivisionsParams{TenantID: p.TenantID, Ids: sub.supervised})
	if err != nil {
		return nil, err
	}
	for _, d := range sub.supervised {
		i := slices.IndexFunc(rows, func(r q.RefDivisionsRow) bool { return r.ID == d })
		if i >= 0 && authz.Can(p, authz.ActionPersonalScoreCheck, authz.Resource{DivisionID: d, UserID: sub.ID}) {
			out = append(out, Ref{d, rows[i].Name})
		}
	}
	return out, nil
}

func (out *Person) summarizeOtherDivisions(visible []uuid.UUID) {
	var other OtherDivisions
	var counted []*float64
	elsewhere := func(d Ref) bool { return !slices.Contains(visible, d.ID) }
	out.KPIs = slices.DeleteFunc(out.KPIs, func(k KPI) bool {
		if !elsewhere(k.Division) {
			return false
		}
		other.KPIs++
		other.MissingPeriods += k.MissingPeriods
		counted = append(counted, k.Counted)
		return true
	})
	out.Projects = slices.DeleteFunc(out.Projects, func(p Project) bool {
		if !elsewhere(p.Division) {
			return false
		}
		other.Projects++
		if p.OnTime {
			other.ProjectsOnTime++
		}
		return true
	})
	other.KPIAverage = progress.PersonKPIAverage(counted)
	if other.KPIs+other.Projects > 0 {
		out.OtherDivisions = &other
	}
}

type yearRows struct {
	locked   *Locked
	kpis     []KPI
	projects []Project
}

func loadYearRows(ctx context.Context, qs *q.Queries, c clock, userID uuid.UUID, year int) (yearRows, error) {
	l, locked, err := lockedScore(ctx, qs, c, userID, year)
	if err != nil {
		return yearRows{}, err
	}
	if locked {
		kpis, projects, err := loadLockedRows(ctx, qs, c.p, l.ID)
		return yearRows{locked: &l, kpis: kpis, projects: projects}, err
	}
	kpis, projects, err := loadPersonRows(ctx, qs, c, userID, year)
	return yearRows{kpis: kpis, projects: projects}, err
}

func (r yearRows) divisionsWithCountedWork(userID uuid.UUID, among []uuid.UUID) []uuid.UUID {
	kpis, projects := r.kpis, r.projects
	if r.locked == nil {
		calc := calculate(userID, kpis, projects, false)
		kpis, projects = calc.KPIs, calc.Projects
	}
	return slices.DeleteFunc(slices.Clone(among), func(d uuid.UUID) bool { return !countsIn(d, kpis, projects) })
}

func countsIn(divisionID uuid.UUID, kpis []KPI, projects []Project) bool {
	return slices.ContainsFunc(kpis, func(k KPI) bool { return k.Division.ID == divisionID }) ||
		slices.ContainsFunc(projects, func(p Project) bool { return p.Division.ID == divisionID })
}

func loadPersonRows(ctx context.Context, qs *q.Queries, c clock, userID uuid.UUID, year int) ([]KPI, []Project, error) {
	only := rowScope{people: []uuid.UUID{userID}}
	kpis, err := loadKPIs(ctx, qs, c, year, only)
	if err != nil {
		return nil, nil, err
	}
	projects, err := loadProjects(ctx, qs, c, year, only)
	return kpis, projects, err
}

func loadLockedRows(ctx context.Context, qs *q.Queries, p authz.Principal, scoreID uuid.UUID) ([]KPI, []Project, error) {
	ks, err := qs.ListPersonalScoreKpis(ctx, q.ListPersonalScoreKpisParams{TenantID: p.TenantID, ScoreID: scoreID})
	if err != nil {
		return nil, nil, err
	}
	kpis := make([]KPI, 0, len(ks))
	for _, r := range ks {
		k := KPI{ID: r.KpiID, Name: r.Name, ObjectiveName: r.ObjectiveName, Division: Ref{r.DivisionID, r.DivisionName},
			Counted: &r.Counted, MissingPeriods: int(r.MissingPeriods), ZeroPeriods: int(r.ZeroPeriods),
			CanOpen: mayOpenKPI(p, r.DivisionID, r.PicIds)}
		if r.Achievement.Valid {
			k.Achievement = &r.Achievement.Float64
		}
		kpis = append(kpis, k)
	}
	ps, err := qs.ListPersonalScoreProjects(ctx, q.ListPersonalScoreProjectsParams{TenantID: p.TenantID, ScoreID: scoreID})
	if err != nil {
		return nil, nil, err
	}
	projects := make([]Project, 0, len(ps))
	for _, r := range ps {
		projects = append(projects, Project{ID: r.ProjectID, Name: r.Name, Division: Ref{r.DivisionID, r.DivisionName},
			DueDate: r.DueDate.Time, CompletedOn: datePtr(r.CompletedOn), OnTime: r.OnTime,
			CanOpen: p.CanReadDivision(r.DivisionID)})
	}
	return kpis, projects, nil
}

type CheckInput struct {
	Year       int32
	DivisionID uuid.UUID
	Note       *string
}

func (s *Service) Check(ctx context.Context, userID uuid.UUID, in CheckInput) (Person, error) {
	return s.change(ctx, userID, in.Year, decision{action: authz.ActionPersonalScoreCheck, division: in.DivisionID},
		func(tx pgx.Tx, c clock, sub subject, year int) error {
			qs := q.New(tx)
			checkable := sub.divisions
			if !c.p.SeesAllDivisions() {
				rows, err := loadYearRows(ctx, qs, c, sub.ID, year)
				if err != nil {
					return err
				}
				checkable = rows.divisionsWithCountedWork(sub.ID, checkable)
			}
			if !slices.Contains(checkable, in.DivisionID) {
				return apperr.ErrNotFound
			}
			if err := requireUnlocked(ctx, qs, c, sub.ID, year); err != nil {
				return err
			}
			id, err := qs.UpsertPersonalScoreCheck(ctx, q.UpsertPersonalScoreCheckParams{TenantID: c.p.TenantID, UserID: sub.ID,
				Year: intconv.SaturateInt16(year), DivisionID: in.DivisionID, Note: pgOptText(in.Note), CheckedBy: c.p.UserID, CheckedAt: pgTime(c.now)})
			if err != nil {
				return err
			}
			after := audit.Fields{"user_id": sub.ID, "year": year, "division_id": in.DivisionID}
			audit.PutText(after, "note", in.Note)
			return audit.Record(ctx, tx, audit.Event{Action: "personal_score.check", EntityType: audit.EntityPersonalScore, EntityID: id, After: after})
		})
}

type SetInput struct {
	Year        int32
	Fingerprint string
	FinalScore  *float64
	Reason      *string
}

func (s *Service) Set(ctx context.Context, userID uuid.UUID, in SetInput) (Person, error) {
	return s.change(ctx, userID, in.Year, decision{action: authz.ActionPersonalScoreSet, ownIfOnlySetter: true},
		func(tx pgx.Tx, c clock, sub subject, year int) error {
			qs := q.New(tx)
			if !c.settable(year) {
				return errNotOpen
			}
			if err := requireUnlocked(ctx, qs, c, sub.ID, year); err != nil {
				return err
			}
			kpis, projects, err := loadPersonRows(ctx, qs, c, sub.ID, year)
			if err != nil {
				return err
			}
			calc := calculate(sub.ID, kpis, projects, true)
			if calc.Score == nil {
				return errNoScore
			}
			if calc.Fingerprint() != in.Fingerprint {
				return errChanged
			}
			return storeScore(ctx, tx, c, sub.ID, year, calc, in)
		})
}

func storeScore(ctx context.Context, tx pgx.Tx, c clock, userID uuid.UUID, year int, calc Calculation, in SetInput) error {
	qs, tenant := q.New(tx), c.p.TenantID
	average, calculated := progress.Round1(*calc.KPIAverage), progress.Round1(*calc.Score)
	final := calculated
	if in.FinalScore != nil {
		final = *in.FinalScore
	}
	id, err := qs.InsertPersonalScore(ctx, q.InsertPersonalScoreParams{TenantID: tenant, UserID: userID, Year: intconv.SaturateInt16(year),
		KpiAverage: average, ProjectPoints: calc.ProjectPoints, CalculatedScore: calculated, FinalScore: final,
		AdjustmentReason: pgOptText(in.Reason), MissingPeriods: intconv.SaturateInt32(calc.MissingPeriods), SetBy: c.p.UserID, SetAt: pgTime(c.now), SelfSet: c.p.UserID == userID})
	if errors.Is(err, pgx.ErrNoRows) {
		return errLocked
	}
	if err != nil {
		return err
	}
	k := q.InsertPersonalScoreKpisParams{TenantID: tenant, ScoreID: id}
	for _, r := range calc.KPIs {
		k.KpiIds = append(k.KpiIds, r.ID)
		k.DivisionNames = append(k.DivisionNames, r.Division.Name)
		k.ObjectiveNames = append(k.ObjectiveNames, r.ObjectiveName)
		k.Names = append(k.Names, r.Name)
		k.Measured = append(k.Measured, r.Achievement != nil)
		k.Actuals = append(k.Actuals, orZero(r.Actual))
		k.Achievements = append(k.Achievements, orZero(r.Achievement))
		k.Counted = append(k.Counted, orZero(r.Counted))
		k.MissingPeriods = append(k.MissingPeriods, intconv.SaturateInt32(r.MissingPeriods))
		k.ZeroPeriods = append(k.ZeroPeriods, intconv.SaturateInt32(r.ZeroPeriods))
	}
	if _, err := qs.InsertPersonalScoreKpis(ctx, k); err != nil {
		return err
	}
	if len(calc.Projects) > 0 {
		p := q.InsertPersonalScoreProjectsParams{TenantID: tenant, ScoreID: id}
		for _, r := range calc.Projects {
			p.ProjectIds = append(p.ProjectIds, r.ID)
			p.DivisionNames = append(p.DivisionNames, r.Division.Name)
			p.Names = append(p.Names, r.Name)
			p.DueDates = append(p.DueDates, pgDate(r.DueDate))
			p.CompletedOn = append(p.CompletedOn, pgOptDate(r.CompletedOn))
			p.OnTime = append(p.OnTime, r.OnTime)
		}
		if _, err := qs.InsertPersonalScoreProjects(ctx, p); err != nil {
			return err
		}
	}
	after := audit.Fields{"user_id": userID, "year": year, "kpi_average": average, "project_points": calc.ProjectPoints,
		"calculated_score": calculated, "final_score": final, "kpi_count": len(calc.KPIs), "project_count": len(calc.Projects),
		"zero_periods": calc.ZeroPeriods, "self_set": c.p.UserID == userID}
	if in.Reason != nil {
		after["adjustment_reason"] = *in.Reason
	}
	return audit.Record(ctx, tx, audit.Event{Action: "personal_score.set", EntityType: audit.EntityPersonalScore, EntityID: id, After: after})
}

type UnlockInput struct {
	Year   int32
	Reason string
}

func (s *Service) Unlock(ctx context.Context, userID uuid.UUID, in UnlockInput) (Person, error) {
	return s.change(ctx, userID, in.Year, decision{action: authz.ActionPersonalScoreSet},
		func(tx pgx.Tx, c clock, sub subject, year int) error {
			qs := q.New(tx)
			l, locked, err := lockedScore(ctx, qs, c, sub.ID, year)
			if err != nil {
				return err
			}
			if !locked {
				return errNotSet
			}
			n, err := qs.UnlockPersonalScore(ctx, q.UnlockPersonalScoreParams{TenantID: c.p.TenantID, ID: l.ID, UnlockedBy: &c.p.UserID,
				UnlockedAt: pgTime(c.now), UnlockReason: pgOptText(&in.Reason)})
			if err != nil {
				return err
			}
			if n == 0 {
				return errNotSet
			}
			return audit.Record(ctx, tx, audit.Event{Action: "personal_score.unlock", EntityType: audit.EntityPersonalScore, EntityID: l.ID,
				Before: audit.Fields{"user_id": sub.ID, "year": year, "final_score": l.FinalScore, "locked": true},
				After:  audit.Fields{"user_id": sub.ID, "year": year, "final_score": l.FinalScore, "locked": false, "unlock_reason": in.Reason}})
		})
}

const sqlOneDecisionPerPersonAndYearAtATime = `
SELECT pg_advisory_xact_lock(hashtextextended('personal_score:' || $1::uuid || ':' || $2::uuid || ':' || $3::integer, 0))`

type decision struct {
	action          authz.Action
	division        uuid.UUID
	ownIfOnlySetter bool
}

func isOnlySetter(ctx context.Context, qs *q.Queries, p authz.Principal, sub subject) (bool, error) {
	if !sub.self || !p.SeesAllDivisions() {
		return false, nil
	}
	return qs.IsOnlyScoreSetter(ctx, q.IsOnlyScoreSetterParams{TenantID: p.TenantID, UserID: p.UserID})
}

func lockIfOnlySetter(ctx context.Context, qs *q.Queries, p authz.Principal) (bool, error) {
	ownRowBeforeSettersToKeepLockOrder := q.LockScoreSetterParams{TenantID: p.TenantID, UserID: p.UserID}
	if err := qs.LockScoreSetter(ctx, ownRowBeforeSettersToKeepLockOrder); err != nil {
		return false, err
	}
	if err := qs.LockScoreSetters(ctx, q.LockScoreSettersParams{TenantID: p.TenantID, UserID: p.UserID}); err != nil {
		return false, err
	}
	return qs.IsOnlyScoreSetter(ctx, q.IsOnlyScoreSetterParams{TenantID: p.TenantID, UserID: p.UserID})
}

func (s *Service) change(ctx context.Context, userID uuid.UUID, year int32, d decision,
	fnBuildingItsOwnQueriesToKeepDevLoginOutOfProdBinary func(tx pgx.Tx, c clock, sub subject, year int) error) (Person, error) {
	c, err := s.clock(ctx)
	if err != nil {
		return Person{}, err
	}
	y, err := c.yearOf(&year)
	if err != nil {
		return Person{}, err
	}
	var out Person
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		sub, err := loadSubject(ctx, q.New(tx), c, userID, y)
		if err != nil {
			return err
		}
		onlySetter := false
		if d.ownIfOnlySetter && sub.self && c.p.SeesAllDivisions() {
			if onlySetter, err = lockIfOnlySetter(ctx, q.New(tx), c.p); err != nil {
				return err
			}
		}
		if err := authz.Require(ctx, d.action, authz.Resource{UserID: sub.ID, DivisionID: d.division, OnlyScoreSetter: onlySetter}); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, sqlOneDecisionPerPersonAndYearAtATime, c.p.TenantID, sub.ID, y); err != nil {
			return err
		}
		if err := fnBuildingItsOwnQueriesToKeepDevLoginOutOfProdBinary(tx, c, sub, y); err != nil {
			return err
		}
		out, err = person(ctx, q.New(tx), c, sub, y)
		return err
	})
	return out, err
}

func lockedScore(ctx context.Context, qs *q.Queries, c clock, userID uuid.UUID, year int) (Locked, bool, error) {
	m, err := loadLocked(ctx, qs, c.p.TenantID, year, []uuid.UUID{userID})
	l, ok := m[userID]
	return l, ok, err
}

func requireUnlocked(ctx context.Context, qs *q.Queries, c clock, userID uuid.UUID, year int) error {
	_, locked, err := lockedScore(ctx, qs, c, userID, year)
	if err != nil {
		return err
	}
	if locked {
		return errLocked
	}
	return nil
}

func notFoundIfNoRows(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return apperr.ErrNotFound
	}
	return err
}

func orZero(v *float64) float64 {
	if v == nil {
		return 0
	}
	return *v
}

func pgTime(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }
