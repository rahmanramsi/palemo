package handlers

import (
	"context"
	"strings"
	"unicode/utf8"
	"uuid"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/org"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/intconv"
	"github.com/palemo/palemo/api/internal/platform/reqctx"
	"github.com/palemo/palemo/api/internal/progress"
)

func missionOut(m org.Mission) gen.Mission {
	return gen.Mission{Id: m.ID, Number: nullableOf(m.Number()), Text: m.Text, ArchivedAt: nullableOf(m.ArchivedAt)}
}

func missionsOut(ms []org.Mission) []gen.Mission {
	out := mapItems(ms, missionOut)
	if len(out) > org.MaxMissions {
		out = out[:org.MaxMissions]
	}
	return out
}

func legacyMissionOut(ms []org.Mission) nullable.Nullable[string] {
	return nullableStr(org.LegacyMissionText(ms))
}

func missionItemsIn(v *apperr.ValidationError, in []gen.MissionInput, allowIDs bool) []org.MissionItem {
	out := make([]org.MissionItem, 0, len(in))
	if len(in) > org.MaxMissions {
		v.Add("missions", "too_many", "At most 20 missions.")
		return out
	}
	seen := make(map[uuid.UUID]bool, len(in))
	for i, it := range in {
		field := apperr.Index("missions", i)
		item := org.MissionItem{Text: requiredName(v, field+".text", it.Text, org.MaxMissionLen)}
		if it.Id != nil {
			switch {
			case !allowIDs:
				v.Add(field+".id", "not_allowed", "New missions have no id.")
			case *it.Id == uuid.Nil() || seen[*it.Id]:
				v.Add(field+".id", "not_allowed", "Duplicate or empty id.")
			}
			seen[*it.Id] = true
			id := *it.Id
			item.ID = &id
		}
		out = append(out, item)
	}
	return out
}

func legacyMissionIn(v *apperr.ValidationError, n nullable.Nullable[string]) (items []org.MissionItem, set bool) {
	text, set := optionalText(v, "mission", n, maxMissionLen)
	if !set {
		return nil, false
	}
	items = []org.MissionItem{}
	if text == nil {
		return items, true
	}
	lines := org.SplitMissionText(*text)
	if len(lines) > org.MaxMissions {
		v.Add("mission", "too_many", "At most 20 missions (one per line).")
		return items, true
	}
	for _, l := range lines {
		if utf8.RuneCountInString(l) > org.MaxMissionLen {
			v.Add("mission", "too_long", "Each mission line must be at most 1000 characters.")
			break
		}
		items = append(items, org.MissionItem{Text: strings.TrimSpace(l)})
	}
	return items, true
}

func missionsIn(v *apperr.ValidationError, missions *[]gen.MissionInput, mission nullable.Nullable[string], allowIDs bool) (items []org.MissionItem, fromText bool) {
	if missions != nil && mission.IsSpecified() {
		v.Add("mission", "not_allowed", "Send either missions or the deprecated mission text, not both.")
		return nil, false
	}
	if missions != nil {
		return missionItemsIn(v, *missions, allowIDs), false
	}
	items, set := legacyMissionIn(v, mission)
	return items, set
}

func missionSummaryOut(it org.MissionSummaryItem) gen.MissionSummaryItem {
	out := gen.MissionSummaryItem{Mission: missionOut(it.Mission), ObjectiveCount: it.ObjectiveCount,
		KpiCount: it.KPIs, ScoredKpiCount: it.ScoredKPIs, MeasuredKpiCount: it.MeasuredKPIs,
		Achievement: nullable.NewNullNullable[float64](),
		ObjectiveRisk: gen.RiskCounts{OnTrack: it.OnTrack, Late: it.Late,
			NotMeasured: it.NotMeasured, Total: it.OnTrack + it.Late + it.NotMeasured}}
	if it.Achievement != nil {
		out.Achievement = nullable.NewNullableWithValue(progress.Round1(*it.Achievement))
	}
	return out
}

func (h *OrgHandlers) GetDivisionMissionSummary(ctx context.Context, req gen.GetDivisionMissionSummaryRequestObject) (gen.GetDivisionMissionSummaryResponseObject, error) {
	today := h.TodayFor(ctx)
	year := intconv.SaturateInt32(today.Year())
	if req.Params.Year != nil {
		year = *req.Params.Year
		if year < objMinYear || year > objMaxYear {
			return nil, errParam("year", "year must be between 2000 and 2100.")
		}
	}
	items, err := h.orgSvc().MissionSummary(ctx, req.DivisionId, year, today)
	if err != nil {
		return nil, err
	}
	body := gen.MissionSummary{Year: year, Items: mapItems(items, missionSummaryOut)}
	return gen.GetDivisionMissionSummary200JSONResponse{Body: body,
		Headers: gen.GetDivisionMissionSummary200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}
