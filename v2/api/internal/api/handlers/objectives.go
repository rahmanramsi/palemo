package handlers

import (
	"context"
	"math"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/oapi-codegen/nullable"
	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
	"github.com/palemo/palemo/v2/api/internal/objectives"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

type ObjectiveHandlers struct {
	*Deps
}

func (h *ObjectiveHandlers) objSvc(ctx context.Context) *objectives.Service {
	return &objectives.Service{InTx: h.InTx, Today: func() time.Time { return h.TodayFor(ctx) }, Files: h.fileSvc(), Events: h.Events}
}

const (
	objMaxDescriptionLen = 4000
	objMaxUnitLen        = 32
	objMinYear           = 2000
	objMaxYear           = 2100
	objMaxNumber         = 1e12
)

func objFloat(p *float64) nullable.Nullable[float64] { return nullableOf(p) }

func legacyRisk(r progress.Risk) gen.Risk {
	if r == progress.NotMeasured {
		return gen.Risk(progress.OnTrack)
	}
	return gen.Risk(r)
}

func objTenantRoleOut(r string) nullable.Nullable[gen.TenantRole] {
	if r == "" {
		return nullable.NewNullNullable[gen.TenantRole]()
	}
	return nullable.NewNullableWithValue(gen.TenantRole(r))
}

func objKpiPicsOut(k objectives.KPI) []gen.TaskAssignee {
	out := make([]gen.TaskAssignee, 0, len(k.PICs))
	for _, x := range k.PICs {
		out = append(out, gen.TaskAssignee{Id: x.ID, Name: x.Name, IsPrimary: x.Primary})
	}
	if len(out) == 0 && k.PicID != nil {
		out = append(out, gen.TaskAssignee{Id: *k.PicID, Name: k.PicName, IsPrimary: true})
	}
	return out
}

func objPicsIn(v *apperr.ValidationError, legacy *uuid.UUID, legacySet bool, ids *[]uuid.UUID) ([]uuid.UUID, bool) {
	list, set := taskPeopleIn(v, "pic_ids", ids, objectives.MaxKpiPics)
	if set && legacySet && ((legacy == nil) != (len(list) == 0) || legacy != nil && len(list) > 0 && list[0] != *legacy) {
		v.Add("pic_id", "not_allowed", "pic_id must be the first entry of pic_ids.")
	}
	return list, set
}

func objKpiPicOut(k objectives.KPI) nullable.Nullable[gen.UserSummary] {
	if k.PicID == nil {
		return nullable.NewNullNullable[gen.UserSummary]()
	}
	return nullable.NewNullableWithValue(gen.UserSummary{Id: *k.PicID, Name: k.PicName})
}

func zeroIfNil(p *float64) float64 {
	if p == nil {
		return 0
	}
	return *p
}

func objKpiPeriodOut(p kpiperiod.Period) gen.KpiPeriod {
	return gen.KpiPeriod{Start: dateOut(p.Start), End: dateOut(p.End), Index: intconv.SaturateInt32(p.Index), Label: p.Label}
}

func objNullablePeriod(p *kpiperiod.Period) nullable.Nullable[gen.KpiPeriod] {
	if p == nil {
		return nullable.NewNullNullable[gen.KpiPeriod]()
	}
	return nullable.NewNullableWithValue(objKpiPeriodOut(*p))
}

func objTrendOut(t *objectives.Trend) nullable.Nullable[gen.KpiTrend] {
	if t == nil {
		return nullable.NewNullNullable[gen.KpiTrend]()
	}
	return nullable.NewNullableWithValue(gen.KpiTrend{
		LastPeriod: objKpiPeriodOut(t.Last), LastValue: t.LastValue,
		PreviousPeriod: objNullablePeriod(t.Previous), PreviousValue: objFloat(t.PreviousValue),
		Delta: objFloat(t.Delta), Improving: nullableOf(t.Improving),
	})
}

func pctOut(p *float64) nullable.Nullable[float64] {
	if p == nil {
		return nullable.NewNullNullable[float64]()
	}
	return nullable.NewNullableWithValue(progress.Round1(*p))
}

func objPeriodsToFillOut(ctx context.Context, st kpiperiod.Status) []gen.KpiPeriodToFill {
	p, _ := caller(ctx)
	return mapItems(st.FillableBy(p.IsAdmin()), func(x kpiperiod.PeriodToFill) gen.KpiPeriodToFill {
		return gen.KpiPeriodToFill{Period: objKpiPeriodOut(x.Period), Overdue: x.Overdue}
	})
}

func objCheckinOut(c objectives.Checkin) gen.KpiCheckin {
	var name *string
	if c.CreatedByName != "" {
		name = &c.CreatedByName
	}
	return gen.KpiCheckin{Id: c.ID, KpiId: c.KpiID, Period: objKpiPeriodOut(c.Period), Value: c.Value,
		Note: nullableStr(c.Note), CreatedBy: c.CreatedBy, CreatedByUser: userRefOut(&c.CreatedBy, name),
		UpdatedBy: c.UpdatedBy, CreatedAt: c.CreatedAt, UpdatedAt: c.UpdatedAt, Version: c.Version,
		EvidenceCount: c.EvidenceCount, FeedbackCount: c.FeedbackCount}
}

func objPeriodsOut(ctx context.Context, k objectives.KPI) *[]gen.KpiPeriodValue {
	ps := k.Periods
	if ps == nil {
		return nil
	}
	caller, _ := caller(ctx)
	out := make([]gen.KpiPeriodValue, 0, len(ps))
	for _, p := range ps {
		v := gen.KpiPeriodValue{Period: objKpiPeriodOut(p.Period), Completed: p.Completed,
			CanCheckin: k.Source == objectives.SourceCheckins && authz.CanFillActual(caller, kpiResource(caller, k), p.Closed),
			Expected:   objFloat(p.Expected), ActualToDate: objFloat(p.ActualToDate),
			Checkin: nullable.NewNullNullable[gen.KpiCheckin]()}
		if p.Checkin != nil {
			v.Checkin = nullable.NewNullableWithValue(objCheckinOut(*p.Checkin))
		}
		out = append(out, v)
	}
	return &out
}

func objKpiSummaryOut(k objectives.KPI) gen.KpiSummary {
	return gen.KpiSummary{
		Id: k.ID, Name: k.Name, Unit: k.Unit, Baseline: zeroIfNil(k.Baseline), Target: zeroIfNil(k.Target),
		Actual: objFloat(k.Actual), Direction: gen.KpiDirection(k.Direction), Weight: k.Weight,
		ActualSource: gen.KpiActualSource(k.Source), Achievement: pctOut(k.Achievement),
		Risk: legacyRisk(k.Risk), RiskStatus: gen.RiskStatus(k.Risk), PicId: nullableOf(k.PicID), Pic: objKpiPicOut(k), Pics: objKpiPicsOut(k),
		Frequency:   gen.KpiFrequency(k.Frequency),
		Aggregation: gen.KpiAggregation(k.Aggregation), TrackingOnly: k.TrackingOnly, Monitoring: k.Monitoring,
		TargetValue: objFloat(k.Target), BaselineValue: objFloat(k.Baseline), LastCheckinAt: nullableOf(k.LastCheckinAt),
		CheckinDue: k.Checkin.Due, CheckinOverdue: k.Checkin.Overdue, NeedsCheckin: k.Checkin.Needs(),
		LastCheckinPeriod: objNullablePeriod(k.LastCheckinPeriod), Trend: objTrendOut(k.Trend),
	}
}

func objKpiSummariesOut(ctx context.Context, ks []objectives.KPI) []gen.KpiSummary {
	out := mapItems(ks, objKpiSummaryOut)
	if p, ok := caller(ctx); ok {
		for i := range out {
			out[i].Permissions = kpiPerms(p, ks[i])
		}
	}
	return out
}

func objKpiOut(ctx context.Context, k objectives.KPI) gen.Kpi {
	pic := objKpiPicOut(k)
	var perms *gen.KpiPermissions
	if p, ok := caller(ctx); ok {
		perms = kpiPerms(p, k)
	}
	var due nullable.Nullable[openapi_types.Date]
	if k.Checkin.DuePeriod != nil {
		due = nullable.NewNullableWithValue(dateOut(k.Checkin.DuePeriod.Start))
	} else {
		due = nullable.NewNullNullable[openapi_types.Date]()
	}
	trackedFrom := nullable.NewNullNullable[openapi_types.Date]()
	if k.Source == objectives.SourceCheckins {
		trackedFrom = nullable.NewNullableWithValue(dateOut(k.Checkin.TrackedFrom))
	}
	return gen.Kpi{
		Id: k.ID, ObjectiveId: k.ObjectiveID, DivisionId: k.DivisionID, Name: k.Name, Unit: k.Unit,
		Baseline: zeroIfNil(k.Baseline), Target: zeroIfNil(k.Target), Direction: gen.KpiDirection(k.Direction), Weight: k.Weight,
		PicId: nullableOf(k.PicID), Pic: pic, Pics: objKpiPicsOut(k), ActualSource: gen.KpiActualSource(k.Source),
		Actual: objFloat(k.Actual), Achievement: pctOut(k.Achievement), Risk: legacyRisk(k.Risk), RiskStatus: gen.RiskStatus(k.Risk),
		TasksTotal: k.TasksTotal, TasksDone: k.TasksDone, Position: k.Position, Version: k.Version,
		CreatedAt: k.CreatedAt, UpdatedAt: k.UpdatedAt, Permissions: perms,
		Frequency:   gen.KpiFrequency(k.Frequency),
		Aggregation: gen.KpiAggregation(k.Aggregation), Definition: nullableStr(k.Definition),
		TrackingOnly: k.TrackingOnly, EvidenceRequired: k.EvidenceRequired, Monitoring: k.Monitoring,
		TargetValue: objFloat(k.Target), BaselineValue: objFloat(k.Baseline), LastCheckinAt: nullableOf(k.LastCheckinAt),
		CurrentPeriod: objNullablePeriod(k.Checkin.Current), CheckinDue: k.Checkin.Due, CheckinOverdue: k.Checkin.Overdue,
		NeedsCheckin: k.Checkin.Needs(), MissingCheckinCount: intconv.SaturateInt32(k.Checkin.MissingCount),
		DuePeriodStart: due, PeriodsToFill: objPeriodsToFillOut(ctx, k.Checkin), CheckinTrackedFrom: trackedFrom, Periods: objPeriodsOut(ctx, k),
		LastCheckinPeriod: objNullablePeriod(k.LastCheckinPeriod), Trend: objTrendOut(k.Trend),
		HasTasks: k.HasTasks,
	}
}

func objOut(ctx context.Context, today time.Time) func(objectives.Objective) gen.Objective {
	p, ok := caller(ctx)
	return func(o objectives.Objective) gen.Objective {
		out := gen.Objective{
			Id: o.ID, DivisionId: o.DivisionID, Year: o.Year, Name: o.Name, Description: nullableStr(o.Description),
			Mission:     missionOut(o.Mission),
			Achievement: pctOut(o.Achievement), Risk: legacyRisk(o.Risk), RiskStatus: gen.RiskStatus(o.Risk), Kpis: objKpiSummariesOut(ctx, o.KPIs),
			Version: o.Version, CreatedBy: o.CreatedBy, CreatedAt: o.CreatedAt, UpdatedAt: o.UpdatedAt,
			CreatedByUser:    userRefOut(&o.CreatedBy, o.CreatedByName),
			MeasuredKpiCount: intconv.SaturateInt32(o.Coverage.Measured), ScoredKpiCount: intconv.SaturateInt32(o.Coverage.Scored),
			MeasuredWeight: intconv.SaturateInt32(o.Coverage.MeasuredWeight),
		}
		if ok {
			f := objPerms(p, o, today)
			out.Permissions = &gen.ObjectiveSummaryPermissions{CanEdit: f.CanEdit, CanDelete: f.CanDelete}
		}
		return out
	}
}

func objDetailOut(ctx context.Context, o objectives.Objective, today time.Time) gen.ObjectiveDetail {
	people := make([]gen.PersonAssignment, 0, len(o.People))
	for _, a := range o.People {
		u := gen.UserSummary{Id: a.User.ID, Name: a.User.Name, TenantRole: objTenantRoleOut(a.User.TenantRole)}
		people = append(people, gen.PersonAssignment{User: u, Role: gen.PeopleRole(a.Role)})
	}
	d := gen.ObjectiveDetail{
		Id: o.ID, DivisionId: o.DivisionID, Year: o.Year, Name: o.Name, Description: nullableStr(o.Description),
		Mission:     missionOut(o.Mission),
		Achievement: pctOut(o.Achievement), Risk: legacyRisk(o.Risk), RiskStatus: gen.RiskStatus(o.Risk), Kpis: objKpiSummariesOut(ctx, o.KPIs),
		Version: o.Version, CreatedBy: o.CreatedBy, CreatedAt: o.CreatedAt, UpdatedAt: o.UpdatedAt, People: people,
		CreatedByUser: userRefOut(&o.CreatedBy, o.CreatedByName), DivisionName: o.DivisionName,
		ActivityVersion:  o.ActivityVersion,
		MeasuredKpiCount: intconv.SaturateInt32(o.Coverage.Measured), ScoredKpiCount: intconv.SaturateInt32(o.Coverage.Scored),
		MeasuredWeight: intconv.SaturateInt32(o.Coverage.MeasuredWeight),
	}
	if p, ok := caller(ctx); ok {
		d.Permissions = objPerms(p, o, today)
	}
	return d
}

func objYear(v *apperr.ValidationError, field string, y int32) {
	if y < objMinYear || y > objMaxYear {
		v.Add(field, "out_of_range", "Must be 2000 to 2100.")
	}
}

func objNumber(v *apperr.ValidationError, field string, x float64) float64 {
	if math.IsNaN(x) || math.IsInf(x, 0) || math.Abs(x) > objMaxNumber {
		v.Add(field, "out_of_range", "Must be between -1e12 and 1e12.")
		return x
	}
	return objectives.Round4(x)
}

func objOptNumber(v *apperr.ValidationError, field string, n nullable.Nullable[float64]) (*float64, bool) {
	x, set := nullableIn(n)
	if x == nil {
		return nil, set
	}
	r := objNumber(v, field, *x)
	return &r, set
}

func objUnit(v *apperr.ValidationError, s string) *string {
	s = strings.TrimSpace(s)
	switch {
	case s == "":
		return nil
	case utf8.RuneCountInString(s) > objMaxUnitLen:
		v.Add("unit", "too_long", "Too long.")
	case !utf8.ValidString(s) || hasControl(s) || strings.ContainsAny(s, "\r\n"):
		v.Add("unit", "invalid_format", "Must be a single line of text.")
	}
	return &s
}

func objDirection(v *apperr.ValidationError, d gen.KpiDirection) progress.Direction {
	if !d.Valid() {
		v.Add("direction", "not_allowed", "Unknown direction.")
	}
	return progress.Direction(d)
}

func objSource(v *apperr.ValidationError, s gen.KpiActualSource) progress.Source {
	if !s.Valid() {
		v.Add("actual_source", "not_allowed", "Must be checkins, tasks_done or tasks_done_percent.")
	}
	return progress.Source(s)
}

func objFrequency(v *apperr.ValidationError, f *gen.KpiFrequency) *kpiperiod.Frequency {
	if f == nil {
		return nil
	}
	if !f.Valid() {
		v.Add("frequency", "not_allowed", "Unknown frequency.")
	}
	x := kpiperiod.Frequency(*f)
	return &x
}

func objAggregation(v *apperr.ValidationError, a *gen.KpiAggregation) *kpiperiod.Aggregation {
	if a == nil {
		return nil
	}
	if !a.Valid() {
		v.Add("aggregation", "not_allowed", "Unknown aggregation.")
	}
	x := kpiperiod.Aggregation(*a)
	return &x
}

const objMaxDefinitionLen = 1000

func objPic(v *apperr.ValidationError, n nullable.Nullable[uuid.UUID]) (*uuid.UUID, bool) {
	id, set := nullableIn(n)
	if id != nil && *id == uuid.Nil() {
		v.Add("pic_id", "invalid_format", "Must be a valid id.")
	}
	return id, set
}

func (h *ObjectiveHandlers) ListObjectives(ctx context.Context, req gen.ListObjectivesRequestObject) (gen.ListObjectivesResponseObject, error) {
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	lp := objectives.ListParams{Cursor: lq.Cursor, Limit: lq.Limit, Year: req.Params.Year, MissionID: req.Params.MissionId}
	if lp.Year != nil && (*lp.Year < objMinYear || *lp.Year > objMaxYear) {
		return nil, errParam("year", "year must be between 2000 and 2100.")
	}
	if req.Params.Risk != nil {
		r := progress.Risk(*req.Params.Risk)
		if !req.Params.Risk.Valid() || !r.Valid() {
			return nil, errParam("risk", "risk must be on_track, late or not_measured.")
		}
		lp.Risk = &r
	}
	page, err := h.objSvc(ctx).ListObjectives(ctx, lp)
	if err != nil {
		return nil, err
	}
	next, prev := pageCursors(page)
	return gen.ListObjectives200JSONResponse{Body: gen.ObjectiveList{
		Items: mapItems(page.Items, objOut(ctx, h.TodayFor(ctx))), NextCursor: next, PrevCursor: prev,
	}, Headers: gen.ListObjectives200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ObjectiveHandlers) ListKpis(ctx context.Context, req gen.ListKpisRequestObject) (gen.ListKpisResponseObject, error) {
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	pr := req.Params
	lp := objectives.KPIListParams{Cursor: lq.Cursor, Limit: lq.Limit, Year: pr.Year, ObjectiveID: pr.ObjectiveId}
	if lp.Year != nil && (*lp.Year < objMinYear || *lp.Year > objMaxYear) {
		return nil, errParam("year", "year must be between 2000 and 2100.")
	}
	if pr.Risk != nil {
		r := progress.Risk(*pr.Risk)
		if !pr.Risk.Valid() || !r.Valid() {
			return nil, errParam("risk", "risk must be on_track, late or not_measured.")
		}
		lp.Risk = &r
	}
	if pr.PicId != nil {
		if *pr.PicId == "me" {
			lp.PicMe = true
		} else if id, err := uuid.Parse(*pr.PicId); err == nil && id != uuid.Nil() {
			lp.PicID = &id
		} else {
			return nil, errParam("pic_id", "pic_id must be me or a user id.")
		}
	}
	if lp.Q, err = nameQuery(pr.Q); err != nil {
		return nil, err
	}
	lp.NeedsCheckin = pr.NeedsCheckin
	lp.WithoutPic = pr.WithoutPic != nil && *pr.WithoutPic
	page, err := h.objSvc(ctx).ListKPIsAcross(ctx, lp)
	if err != nil {
		return nil, err
	}
	next, prev := pageCursors(page)
	items := mapItems(page.Items, func(it objectives.KPIWithObjective) gen.KpiWithObjective {
		return gen.KpiWithObjective{Kpi: objKpiOut(ctx, it.KPI), Objective: gen.KpiObjectiveRef{
			Id: it.Objective.ID, Name: it.Objective.Name, Year: it.Objective.Year, DivisionId: it.Objective.DivisionID}}
	})
	return gen.ListKpis200JSONResponse{Body: gen.KpiWithObjectiveList{Items: items, NextCursor: next, PrevCursor: prev},
		Headers: gen.ListKpis200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ObjectiveHandlers) GetMyActualsToFillCount(ctx context.Context, _ gen.GetMyActualsToFillCountRequestObject) (gen.GetMyActualsToFillCountResponseObject, error) {
	n, err := h.objSvc(ctx).CountMyActualsToFill(ctx)
	if err != nil {
		return nil, err
	}
	return gen.GetMyActualsToFillCount200JSONResponse{Body: gen.ActualsToFillCount{Count: intconv.SaturateInt32(n)},
		Headers: gen.GetMyActualsToFillCount200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ObjectiveHandlers) CreateObjective(ctx context.Context, req gen.CreateObjectiveRequestObject) (gen.CreateObjectiveResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	v := &apperr.ValidationError{}
	in := objectives.ObjectiveInput{DivisionID: b.DivisionId, MissionID: b.MissionId, Year: b.Year, Name: requiredName(v, "name", b.Name, maxNameLen)}
	if b.DivisionId == uuid.Nil() {
		v.Add("division_id", "required", "Required.")
	}
	if b.MissionId != nil && *b.MissionId == uuid.Nil() {
		v.Add("mission_id", "invalid_format", "Must be a valid id.")
	}
	objYear(v, "year", b.Year)
	in.Description, _ = optionalText(v, "description", b.Description, objMaxDescriptionLen)
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	o, err := h.objSvc(ctx).CreateObjective(ctx, in)
	if err != nil {
		return nil, err
	}
	return gen.CreateObjective201JSONResponse{Body: objDetailOut(ctx, o, h.TodayFor(ctx)), Headers: gen.CreateObjective201ResponseHeaders{
		ETag: ETag(o.Version), Location: apiBase + "/objectives/" + o.ID.String(), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ObjectiveHandlers) GetObjective(ctx context.Context, req gen.GetObjectiveRequestObject) (gen.GetObjectiveResponseObject, error) {
	o, err := h.objSvc(ctx).GetObjective(ctx, req.ObjectiveId)
	if err != nil {
		return nil, err
	}
	return gen.GetObjective200JSONResponse{Body: objDetailOut(ctx, o, h.TodayFor(ctx)), Headers: gen.GetObjective200ResponseHeaders{
		ETag: ETag(o.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ObjectiveHandlers) UpdateObjective(ctx context.Context, req gen.UpdateObjectiveRequestObject) (gen.UpdateObjectiveResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	if b.Name == nil && b.Year == nil && !b.Description.IsSpecified() && b.MissionId == nil {
		return nil, errNoFields()
	}
	v := &apperr.ValidationError{}
	var in objectives.ObjectivePatch
	if b.Name != nil {
		n := requiredName(v, "name", *b.Name, maxNameLen)
		in.Name = &n
	}
	if b.Year != nil {
		objYear(v, "year", *b.Year)
		in.Year = b.Year
	}
	if b.MissionId != nil {
		if *b.MissionId == uuid.Nil() {
			v.Add("mission_id", "invalid_format", "Must be a valid id.")
		}
		in.MissionID = b.MissionId
	}
	in.Description, in.SetDescription = optionalText(v, "description", b.Description, objMaxDescriptionLen)
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	o, err := h.objSvc(ctx).UpdateObjective(ctx, req.ObjectiveId, version, in)
	if err != nil {
		return nil, err
	}
	return gen.UpdateObjective200JSONResponse{Body: objDetailOut(ctx, o, h.TodayFor(ctx)), Headers: gen.UpdateObjective200ResponseHeaders{
		ETag: ETag(o.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ObjectiveHandlers) DeleteObjective(ctx context.Context, req gen.DeleteObjectiveRequestObject) (gen.DeleteObjectiveResponseObject, error) {
	version, present, err := ParseIfMatchOptional(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	var vp *int32
	if present {
		vp = &version
	}
	if err := h.objSvc(ctx).DeleteObjective(ctx, req.ObjectiveId, vp); err != nil {
		return nil, err
	}
	return gen.DeleteObjective204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ObjectiveHandlers) SetObjectivePeople(ctx context.Context, req gen.SetObjectivePeopleRequestObject) (gen.SetObjectivePeopleResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	v := &apperr.ValidationError{}
	ps := req.Body.People
	switch {
	case ps == nil:
		v.Add("people", "required", "Required (send [] for an empty set).")
	case len(ps) > objectives.MaxPeople:
		v.Add("people", "too_many", "At most 200 people.")
	}
	in := make([]objectives.PersonInput, 0, len(ps))
	seen := make(map[uuid.UUID]struct{}, len(ps))
	for i, p := range ps {
		if len(ps) > objectives.MaxPeople {
			break
		}
		f := apperr.Index("people", i)
		if p.UserId == uuid.Nil() {
			v.Add(f+".user_id", "required", "Required.")
		} else if _, dup := seen[p.UserId]; dup {
			v.Add(f+".user_id", "not_allowed", "A user may appear at most once.")
		}
		seen[p.UserId] = struct{}{}
		if p.IsPic != nil && *p.IsPic {
			v.Add(f+".is_pic", "not_allowed", "Objectives have no PIC.")
		}
		if !p.Role.Valid() {
			v.Add(f+".role", "not_allowed", "Unknown role.")
		}
		in = append(in, objectives.PersonInput{UserID: p.UserId, Role: string(p.Role)})
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	o, err := h.objSvc(ctx).SetPeople(ctx, req.ObjectiveId, version, in)
	if err != nil {
		return nil, err
	}
	return gen.SetObjectivePeople200JSONResponse{Body: objDetailOut(ctx, o, h.TodayFor(ctx)), Headers: gen.SetObjectivePeople200ResponseHeaders{
		ETag: ETag(o.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ObjectiveHandlers) SetObjectiveKpiWeights(ctx context.Context, req gen.SetObjectiveKpiWeightsRequestObject) (gen.SetObjectiveKpiWeightsResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	v := &apperr.ValidationError{}
	ws := req.Body.Weights
	switch {
	case len(ws) == 0:
		v.Add("weights", "required", "List every KPI of the objective.")
	case len(ws) > objectives.MaxKPIsPerObjective:
		v.Add("weights", "too_many", "At most 50 KPIs.")
	}
	in := make([]objectives.WeightInput, 0, len(ws))
	seen := make(map[uuid.UUID]struct{}, len(ws))
	for i, w := range ws {
		if len(ws) > objectives.MaxKPIsPerObjective {
			break
		}
		f := apperr.Index("weights", i)
		if w.KpiId == uuid.Nil() {
			v.Add(f+".kpi_id", "required", "Required.")
		} else if _, dup := seen[w.KpiId]; dup {
			v.Add(f+".kpi_id", "not_allowed", "Each KPI may appear only once.")
		}
		seen[w.KpiId] = struct{}{}
		if w.Weight < 1 || w.Weight > 100 {
			v.Add(f+".weight", "out_of_range", "Must be 1 to 100.")
		}
		in = append(in, objectives.WeightInput{KpiID: w.KpiId, Weight: w.Weight})
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	o, err := h.objSvc(ctx).SetWeights(ctx, req.ObjectiveId, version, in)
	if err != nil {
		return nil, err
	}
	return gen.SetObjectiveKpiWeights200JSONResponse{Body: objDetailOut(ctx, o, h.TodayFor(ctx)), Headers: gen.SetObjectiveKpiWeights200ResponseHeaders{
		ETag: ETag(o.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ObjectiveHandlers) ListObjectiveKpis(ctx context.Context, req gen.ListObjectiveKpisRequestObject) (gen.ListObjectiveKpisResponseObject, error) {
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	page, err := h.objSvc(ctx).ListKPIs(ctx, req.ObjectiveId, lq.Cursor, lq.Limit)
	if err != nil {
		return nil, err
	}
	next, prev := pageCursors(page)
	return gen.ListObjectiveKpis200JSONResponse{Body: gen.KpiList{
		Items: mapItems(page.Items, func(k objectives.KPI) gen.Kpi { return objKpiOut(ctx, k) }), NextCursor: next, PrevCursor: prev,
	}, Headers: gen.ListObjectiveKpis200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ObjectiveHandlers) CreateKpi(ctx context.Context, req gen.CreateKpiRequestObject) (gen.CreateKpiResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	v := &apperr.ValidationError{}
	in := objectives.KPIInput{
		Name: requiredName(v, "name", b.Name, maxNameLen), Unit: objUnit(v, b.Unit),
		Direction: objDirection(v, b.Direction), Source: objSource(v, b.ActualSource),
		Frequency: objFrequency(v, b.Frequency), Aggregation: objAggregation(v, b.Aggregation),
		TrackingOnly:     b.TrackingOnly != nil && *b.TrackingOnly,
		EvidenceRequired: b.EvidenceRequired != nil && *b.EvidenceRequired,
	}
	in.Baseline, _ = objOptNumber(v, "baseline", b.Baseline)
	in.Target, _ = objOptNumber(v, "target", b.Target)
	in.Definition, _ = optionalText(v, "definition", b.Definition, objMaxDefinitionLen)
	var picSet bool
	in.PicID, picSet = objPic(v, b.PicId)
	in.PicIDs, _ = objPicsIn(v, in.PicID, picSet, b.PicIds)
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	k, err := h.objSvc(ctx).CreateKPI(ctx, req.ObjectiveId, in)
	if err != nil {
		return nil, err
	}
	return gen.CreateKpi201JSONResponse{Body: objKpiOut(ctx, k), Headers: gen.CreateKpi201ResponseHeaders{
		ETag: ETag(k.Version), Location: apiBase + "/kpis/" + k.ID.String(), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ObjectiveHandlers) GetKpi(ctx context.Context, req gen.GetKpiRequestObject) (gen.GetKpiResponseObject, error) {
	k, err := h.objSvc(ctx).GetKPI(ctx, req.KpiId)
	if err != nil {
		return nil, err
	}
	return gen.GetKpi200JSONResponse{Body: objKpiOut(ctx, k), Headers: gen.GetKpi200ResponseHeaders{
		ETag: ETag(k.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ObjectiveHandlers) UpdateKpi(ctx context.Context, req gen.UpdateKpiRequestObject) (gen.UpdateKpiResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	if b.Name == nil && b.Unit == nil && !b.Baseline.IsSpecified() && !b.Target.IsSpecified() && b.Direction == nil &&
		!b.PicId.IsSpecified() && b.PicIds == nil && b.ActualSource == nil && !b.Definition.IsSpecified() &&
		b.Frequency == nil && b.Aggregation == nil && b.TrackingOnly == nil && b.EvidenceRequired == nil {
		return nil, errNoFields()
	}
	v := &apperr.ValidationError{}
	var in objectives.KPIPatch
	if b.Name != nil {
		n := requiredName(v, "name", *b.Name, maxNameLen)
		in.Name = &n
	}
	if b.Unit != nil {
		in.SetUnit, in.Unit = true, objUnit(v, *b.Unit)
	}
	in.Baseline, in.SetBaseline = objOptNumber(v, "baseline", b.Baseline)
	in.Target, in.SetTarget = objOptNumber(v, "target", b.Target)
	in.Definition, in.SetDefinition = optionalText(v, "definition", b.Definition, objMaxDefinitionLen)
	in.Frequency = objFrequency(v, b.Frequency)
	in.Aggregation = objAggregation(v, b.Aggregation)
	in.TrackingOnly = b.TrackingOnly
	in.EvidenceRequired = b.EvidenceRequired
	if b.Direction != nil {
		d := objDirection(v, *b.Direction)
		in.Direction = &d
	}
	if b.ActualSource != nil {
		s := objSource(v, *b.ActualSource)
		in.Source = &s
	}
	in.PicID, in.SetPic = objPic(v, b.PicId)
	in.PicIDs, in.SetPics = objPicsIn(v, in.PicID, in.SetPic, b.PicIds)
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	k, err := h.objSvc(ctx).UpdateKPI(ctx, req.KpiId, version, in)
	if err != nil {
		return nil, err
	}
	return gen.UpdateKpi200JSONResponse{Body: objKpiOut(ctx, k), Headers: gen.UpdateKpi200ResponseHeaders{
		ETag: ETag(k.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ObjectiveHandlers) DeleteKpi(ctx context.Context, req gen.DeleteKpiRequestObject) (gen.DeleteKpiResponseObject, error) {
	version, present, err := ParseIfMatchOptional(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	var vp *int32
	if present {
		vp = &version
	}
	if err := h.objSvc(ctx).DeleteKPI(ctx, req.KpiId, vp); err != nil {
		return nil, err
	}
	return gen.DeleteKpi204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}
