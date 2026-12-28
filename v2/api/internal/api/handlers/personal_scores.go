package handlers

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/personalscore"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

func (h *DashboardHandlers) scores() *personalscore.Service {
	return &personalscore.Service{InTx: h.InTx, Now: h.NowTime}
}

func scoreErr(err error) error {
	if p, ok := errors.AsType[*personalscore.InvalidParameterError](err); ok {
		return errParam(p.Field, p.Detail)
	}
	return err
}

func scoreText(v *apperr.ValidationError, field string, s *string) *string {
	if s == nil {
		return nil
	}
	t := strings.TrimSpace(*s)
	if t == "" {
		return nil
	}
	if hasControlExceptNewline(t) {
		v.Add(field, "invalid_format", "Contains invalid characters.")
	}
	if utf8.RuneCountInString(t) > personalscore.MaxTextLen {
		v.Add(field, "too_long", "At most 1000 characters.")
	}
	return &t
}

func scoreYear(v *apperr.ValidationError, year int32) int32 {
	if year < personalscore.MinYear || year > personalscore.MaxYear {
		v.Add("year", "out_of_range", "Must be between 2000 and 2100.")
	}
	return year
}

func (h *DashboardHandlers) ListDivisionPersonalScores(ctx context.Context, req gen.ListDivisionPersonalScoresRequestObject) (gen.ListDivisionPersonalScoresResponseObject, error) {
	l, err := h.scores().ListDivision(ctx, req.DivisionId, req.Params.Year)
	if err != nil {
		return nil, scoreErr(err)
	}
	return gen.ListDivisionPersonalScores200JSONResponse{Body: gen.PersonalScoreList{
		Division: scoreDivisionOut(l.Division), Year: i32(l.Year), AsOf: dateOut(l.AsOf),
		Items: mapItems(l.People, scoreRowOut), KpisWithoutPic: i32(l.KPIsWithoutPIC), Truncated: l.Truncated,
	}, Headers: gen.ListDivisionPersonalScores200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *DashboardHandlers) GetPersonalScore(ctx context.Context, req gen.GetPersonalScoreRequestObject) (gen.GetPersonalScoreResponseObject, error) {
	p, err := h.scores().GetPerson(ctx, req.UserId, req.Params.Year)
	if err != nil {
		return nil, scoreErr(err)
	}
	return gen.GetPersonalScore200JSONResponse{Body: scoreOut(p),
		Headers: gen.GetPersonalScore200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *DashboardHandlers) CheckPersonalScore(ctx context.Context, req gen.CheckPersonalScoreRequestObject) (gen.CheckPersonalScoreResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	v := &apperr.ValidationError{}
	in := personalscore.CheckInput{Year: scoreYear(v, req.Body.Year), DivisionID: req.Body.DivisionId, Note: scoreText(v, "note", req.Body.Note)}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	p, err := h.scores().Check(ctx, req.UserId, in)
	if err != nil {
		return nil, scoreErr(err)
	}
	return gen.CheckPersonalScore200JSONResponse{Body: scoreOut(p),
		Headers: gen.CheckPersonalScore200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *DashboardHandlers) SetPersonalScore(ctx context.Context, req gen.SetPersonalScoreRequestObject) (gen.SetPersonalScoreResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	v := &apperr.ValidationError{}
	in := personalscore.SetInput{Year: scoreYear(v, req.Body.Year), Fingerprint: req.Body.Calculation,
		FinalScore: req.Body.FinalScore, Reason: scoreText(v, "reason", req.Body.Reason)}
	switch {
	case in.FinalScore == nil && in.Reason != nil:
		v.Add("reason", "not_allowed", "Only allowed with an adjusted score.")
	case in.FinalScore != nil:
		if in.Reason == nil {
			v.Add("reason", "required", "A reason is required for an adjusted score.")
		}
		if *in.FinalScore < 0 || *in.FinalScore > progress.PersonScoreMax {
			v.Add("final_score", "out_of_range", "Must be between 0 and 120.")
		} else if progress.Round1(*in.FinalScore) != *in.FinalScore {
			v.Add("final_score", "invalid_format", "At most 1 decimal.")
		}
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	p, err := h.scores().Set(ctx, req.UserId, in)
	if err != nil {
		return nil, scoreErr(err)
	}
	return gen.SetPersonalScore200JSONResponse{Body: scoreOut(p),
		Headers: gen.SetPersonalScore200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *DashboardHandlers) UnlockPersonalScore(ctx context.Context, req gen.UnlockPersonalScoreRequestObject) (gen.UnlockPersonalScoreResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	v := &apperr.ValidationError{}
	in := personalscore.UnlockInput{Year: scoreYear(v, req.Body.Year)}
	if reason := scoreText(v, "reason", &req.Body.Reason); reason != nil {
		in.Reason = *reason
	} else {
		v.Add("reason", "required", "A reason is required.")
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	p, err := h.scores().Unlock(ctx, req.UserId, in)
	if err != nil {
		return nil, scoreErr(err)
	}
	return gen.UnlockPersonalScore200JSONResponse{Body: scoreOut(p),
		Headers: gen.UnlockPersonalScore200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func scoreDivisionOut(r personalscore.Ref) gen.DivisionRef {
	return gen.DivisionRef{Id: r.ID, Name: r.Name}
}

func scoreUserOut(r personalscore.Ref) gen.UserSummary {
	return gen.UserSummary{Id: r.ID, Name: r.Name}
}

func scoreRowOut(r personalscore.PersonRow) gen.PersonalScoreRow {
	return gen.PersonalScoreRow{Person: scoreUserOut(r.Person), KpiAverage: dashPctOut(r.KPIAverage), ProjectPoints: r.ProjectPoints,
		Score: dashPctOut(r.Score), MissingPeriods: i32(r.MissingPeriods), SetAt: nullableTimeOut(r.SetAt)}
}

func scoreProjectOut(p personalscore.Project) gen.PersonalScoreProject {
	return gen.PersonalScoreProject{Id: p.ID, Name: p.Name, Division: scoreDivisionOut(p.Division), DueDate: dateOut(p.DueDate),
		CompletedOn: nullableDateOut(p.CompletedOn), OnTime: p.OnTime, CanOpen: p.CanOpen}
}

func scoreOut(p personalscore.Person) gen.PersonalScore {
	out := gen.PersonalScore{Person: scoreUserOut(p.Person), Year: i32(p.Year), AsOf: dateOut(p.AsOf),
		KpiAverage: dashPctOut(p.KPIAverage), ProjectPoints: p.ProjectPoints, CalculatedScore: dashPctOut(p.CalculatedScore),
		Score: dashPctOut(p.Score), AdjustmentReason: nullableOf(p.AdjustmentReason), SetAt: nullableTimeOut(p.SetAt),
		SetBy: nullable.NewNullNullable[gen.UserSummary](), SelfSet: p.SelfSet, MissingPeriods: i32(p.MissingPeriods),
		Kpis: mapItems(p.KPIs, func(k personalscore.KPI) gen.PersonalScoreKpi {
			return gen.PersonalScoreKpi{Id: k.ID, Name: k.Name, ObjectiveName: k.ObjectiveName, Division: scoreDivisionOut(k.Division),
				Achievement: dashPctOut(k.Achievement), Counted: dashPctOut(k.Counted), MissingPeriods: i32(k.MissingPeriods),
				ZeroPeriods: i32(k.ZeroPeriods), CanOpen: k.CanOpen}
		}),
		Projects:       mapItems(p.Projects, scoreProjectOut),
		OtherDivisions: nullable.NewNullNullable[gen.PersonalScoreOtherDivisions](),
		Checks: mapItems(p.Checks, func(c personalscore.Check) gen.PersonalScoreCheck {
			return gen.PersonalScoreCheck{Division: scoreDivisionOut(c.Division), Note: nullableOf(c.Note),
				CheckedBy: scoreUserOut(c.CheckedBy), CheckedAt: c.CheckedAt.In(time.UTC)}
		}),
		IfSet:       nullable.NewNullNullable[gen.PersonalScorePreview](),
		Permissions: gen.PersonalScorePermissions{CanUnlock: p.CanUnlock, CheckDivisions: mapItems(p.CanCheckIn, scoreDivisionOut)}}
	if p.SetBy != nil {
		out.SetBy = nullable.NewNullableWithValue(scoreUserOut(*p.SetBy))
	}
	if o := p.OtherDivisions; o != nil {
		out.OtherDivisions = nullable.NewNullableWithValue(gen.PersonalScoreOtherDivisions{KpiCount: i32(o.KPIs), KpiAverage: dashPctOut(o.KPIAverage),
			MissingPeriods: i32(o.MissingPeriods), ProjectCount: i32(o.Projects), ProjectsOnTime: i32(o.ProjectsOnTime)})
	}
	if s := p.IfSet; s != nil {
		out.IfSet = nullable.NewNullableWithValue(gen.PersonalScorePreview{Calculation: s.Fingerprint, KpiAverage: dashPctOut(&s.KPIAverage),
			Score: dashPctOut(&s.Score), UnfilledKpiCount: i32(s.UnfilledKPIs), ZeroPeriodCount: i32(s.ZeroPeriods)})
	}
	return out
}
