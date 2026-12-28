package personalscore

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

const (
	MaxPeople        = 500
	MaxKPIRows       = 20000
	MaxProjectRows   = 5000
	MaxTextLen       = 1000
	MinYear          = 2000
	MaxYear          = 2100
	StatementTimeout = 10 * time.Second
	FirstMonthToSet  = time.December
)

const (
	CodeChanged = "personal_score_changed"
	CodeLocked  = "personal_score_locked"
	CodeNotSet  = "personal_score_not_set"
	CodeNotOpen = "personal_score_not_open"
	CodeNoScore = "personal_score_no_kpis"
)

var (
	errChanged = apperr.New(apperr.ErrConflict, CodeChanged, "The score changed after it was opened. Check the new number first.")
	errLocked  = apperr.New(apperr.ErrConflict, CodeLocked, "The score is already set.")
	errNotSet  = apperr.New(apperr.ErrConflict, CodeNotSet, "The score is not set.")
	errNotOpen = apperr.New(apperr.ErrConflict, CodeNotOpen, "Scores of a year can be set from December 1 of that year.")
	errNoScore = apperr.New(apperr.ErrConflict, CodeNoScore, "The person has no scored KPI in this year.")
)

var errTooManyRows = errors.New("personalscore: more KPIs or projects than one calculation may read")

type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

type Service struct {
	InTx TxRunner
	Now  func() time.Time
}

type Ref struct {
	ID   uuid.UUID
	Name string
}

type KPI struct {
	ID             uuid.UUID
	Name           string
	ObjectiveID    uuid.UUID
	ObjectiveName  string
	Division       Ref
	Weight         int
	Monitoring     bool
	Actual         *float64
	Achievement    *float64
	Counted        *float64
	MissingPeriods int
	ZeroPeriods    int
	CanOpen        bool
	pics           []uuid.UUID
	periods        periods
}

type Project struct {
	ID          uuid.UUID
	Name        string
	Division    Ref
	DueDate     time.Time
	CompletedOn *time.Time
	OnTime      bool
	CanOpen     bool
	workers     []uuid.UUID
}

type Calculation struct {
	KPIAverage     *float64
	ProjectPoints  float64
	Score          *float64
	MissingPeriods int
	UnfilledKPIs   int
	ZeroPeriods    int
	KPIs           []KPI
	Projects       []Project
}

type Locked struct {
	ID               uuid.UUID
	KPIAverage       float64
	ProjectPoints    float64
	CalculatedScore  float64
	FinalScore       float64
	AdjustmentReason *string
	MissingPeriods   int
	SetBy            Ref
	SetAt            time.Time
	SelfSet          bool
}

type clock struct {
	p     authz.Principal
	now   time.Time
	today time.Time
}

func (s *Service) clock(ctx context.Context) (clock, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return clock{}, err
	}
	now := time.Now()
	if s.Now != nil {
		now = s.Now()
	}
	return clock{p: p, now: now, today: progress.DateOf(now, p.Loc())}, nil
}

func (c clock) entryClosed(year int) bool {
	return !kpiperiod.AnyOpenForActuals(kpiperiod.Monthly, year, c.today)
}

func (c clock) settable(year int) bool {
	return !c.today.Before(progress.Date(year, FirstMonthToSet, 1))
}

func (c clock) yearOf(y *int32) (int, error) {
	if y == nil {
		return c.today.Year(), nil
	}
	if *y < MinYear || *y > MaxYear {
		return 0, &InvalidParameterError{Field: "year", Detail: "year must be between 2000 and 2100."}
	}
	return int(*y), nil
}

type InvalidParameterError struct{ Field, Detail string }

func (e *InvalidParameterError) Error() string { return e.Field + ": " + e.Detail }

func (s *Service) inTx(ctx context.Context, fnBuildingItsOwnQueriesToKeepDevLoginOutOfProdBinary func(tx pgx.Tx) error) error {
	return s.InTx(ctx, func(tx pgx.Tx) error {
		if err := db.SetLocalStatementTimeout(ctx, tx, StatementTimeout); err != nil {
			return err
		}
		if err := db.SetLocalJITOff(ctx, tx); err != nil {
			return err
		}
		return fnBuildingItsOwnQueriesToKeepDevLoginOutOfProdBinary(tx)
	})
}

type rowScope struct {
	division *uuid.UUID
	people   []uuid.UUID
}

func loadKPIs(ctx context.Context, qs *q.Queries, c clock, year int, sc rowScope) ([]KPI, error) {
	rows, err := qs.YearKpiResults(ctx, q.YearKpiResultsParams{TenantID: c.p.TenantID, Year: intconv.SaturateInt16(year),
		DivisionID: sc.division, UserIds: sc.people, RowLimit: MaxKPIRows + 1})
	if err != nil {
		return nil, err
	}
	if len(rows) > MaxKPIRows {
		return nil, errTooManyRows
	}
	out := make([]KPI, 0, len(rows))
	for _, r := range rows {
		k := KPI{ID: r.ID, Name: r.Name, ObjectiveID: r.ObjectiveID, ObjectiveName: r.ObjectiveName,
			Division: Ref{r.DivisionID, r.DivisionName}, Weight: int(r.Weight), Monitoring: r.Monitoring, pics: mergedPICs(r.PicIds, r.FormerPicIds),
			CanOpen: mayOpenKPI(c.p, r.DivisionID, r.PicIds)}
		if r.HasActual {
			k.Actual = &r.Actual
		}
		if r.Measured {
			k.Achievement = &r.Achievement
		}
		if progress.Source(r.ActualSource) == progress.SourceCheckins {
			frequency := kpiperiod.Frequency(r.Frequency)
			filled := make([]time.Time, 0, len(r.CheckinStarts))
			for _, d := range r.CheckinStarts {
				filled = append(filled, d.Time)
			}
			trackedFrom := kpiperiod.TrackedFrom(frequency, year, kpiperiod.Today(r.CreatedAt.Time, c.p.Loc()))
			k.MissingPeriods = kpiperiod.CheckinStatus(frequency, year, c.today, trackedFrom, filled).MissingCount
			k.periods = periodsOf(kpiperiod.Aggregation(r.Aggregation), frequency, year, c.today, trackedFrom, filled)
		}
		out = append(out, k)
	}
	return out, nil
}

func loadProjects(ctx context.Context, qs *q.Queries, c clock, year int, sc rowScope) ([]Project, error) {
	rows, err := qs.YearProjectResults(ctx, q.YearProjectResultsParams{TenantID: c.p.TenantID, Year: intconv.SaturateInt32(year),
		Today: pgDate(c.today), Tz: c.p.Loc().String(), DivisionID: sc.division, UserIds: sc.people, RowLimit: MaxProjectRows + 1})
	if err != nil {
		return nil, err
	}
	if len(rows) > MaxProjectRows {
		return nil, errTooManyRows
	}
	out := make([]Project, 0, len(rows))
	for _, r := range rows {
		out = append(out, Project{ID: r.ID, Name: r.Name, Division: Ref{r.DivisionID, r.DivisionName},
			CanOpen: c.p.CanReadDivision(r.DivisionID),
			DueDate: r.DueDate.Time, CompletedOn: datePtr(r.CompletedOn), OnTime: r.OnTime, workers: r.WorkerIds})
	}
	return out, nil
}

func calculate(person uuid.UUID, kpis []KPI, projects []Project, final bool) Calculation {
	out := Calculation{KPIs: []KPI{}, Projects: []Project{}}
	var counted []*float64
	for _, k := range kpis {
		if k.Monitoring || !slices.Contains(k.pics, person) {
			continue
		}
		zero := k.periods.zero(final)
		k.Counted = progress.PersonKPICounted(
			progress.WithUnfilledPeriodsAsZero(k.Achievement, k.periods.counted(zero), zero), final || zero > 0)
		k.MissingPeriods = max(k.MissingPeriods, zero)
		if k.Achievement == nil {
			out.UnfilledKPIs++
		} else {
			k.ZeroPeriods = zero
			out.ZeroPeriods += zero
		}
		out.MissingPeriods += k.MissingPeriods
		counted = append(counted, k.Counted)
		out.KPIs = append(out.KPIs, k)
	}
	onTime := 0
	for _, p := range projects {
		if !slices.Contains(p.workers, person) {
			continue
		}
		if p.OnTime {
			onTime++
		}
		out.Projects = append(out.Projects, p)
	}
	out.KPIAverage = progress.PersonKPIAverage(counted)
	out.ProjectPoints = progress.PersonProjectPoints(onTime)
	out.Score = progress.PersonScore(out.KPIAverage, onTime)
	return out
}

func (c Calculation) Fingerprint() string {
	h := sha256.New()
	number := func(v *float64) string {
		if v == nil {
			return "-"
		}
		return fmt.Sprintf("%.4f", *v)
	}
	kpis := slices.Clone(c.KPIs)
	slices.SortFunc(kpis, func(a, b KPI) int { return a.ID.Compare(b.ID) })
	for _, k := range kpis {
		fmt.Fprintf(h, "kpi %s %s %s %d %d\n", k.ID, number(k.Achievement), number(k.Counted), k.MissingPeriods, k.ZeroPeriods)
	}
	projects := slices.Clone(c.Projects)
	slices.SortFunc(projects, func(a, b Project) int { return a.ID.Compare(b.ID) })
	for _, p := range projects {
		fmt.Fprintf(h, "project %s %t\n", p.ID, p.OnTime)
	}
	return hex.EncodeToString(h.Sum(nil))
}

func loadLocked(ctx context.Context, qs *q.Queries, tenant uuid.UUID, year int, people []uuid.UUID) (map[uuid.UUID]Locked, error) {
	rows, err := qs.ListLockedPersonalScores(ctx, q.ListLockedPersonalScoresParams{TenantID: tenant,
		Year: intconv.SaturateInt16(year), UserIds: people})
	if err != nil {
		return nil, err
	}
	out := make(map[uuid.UUID]Locked, len(rows))
	for _, r := range rows {
		out[r.UserID] = Locked{ID: r.ID, KPIAverage: r.KpiAverage, ProjectPoints: r.ProjectPoints,
			CalculatedScore: r.CalculatedScore, FinalScore: r.FinalScore, AdjustmentReason: textPtr(r.AdjustmentReason),
			MissingPeriods: int(r.MissingPeriods), SetBy: Ref{r.SetBy, r.SetByName}, SetAt: r.SetAt.Time, SelfSet: r.SelfSet}
	}
	return out, nil
}

func pgDate(t time.Time) pgtype.Date { return pgtype.Date{Time: t, Valid: true} }

func pgOptDate(t *time.Time) pgtype.Date {
	if t == nil {
		return pgtype.Date{}
	}
	return pgDate(*t)
}

func pgOptText(s *string) pgtype.Text {
	if s == nil {
		return pgtype.Text{}
	}
	return pgtype.Text{String: *s, Valid: true}
}

func datePtr(d pgtype.Date) *time.Time {
	if !d.Valid {
		return nil
	}
	return &d.Time
}

func textPtr(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	return &t.String
}
