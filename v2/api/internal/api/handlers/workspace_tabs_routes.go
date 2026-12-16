package handlers

import (
	"math"
	"regexp"
	"slices"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
)

const MaxWorkspaceTabs = 8

type searchKind struct {
	kind string
	enum []string
}

var (
	sUUID    = searchKind{kind: "uuid"}
	sDate    = searchKind{kind: "date"}
	sWeek    = searchKind{kind: "week"}
	sYear    = searchKind{kind: "year"}
	sLimit   = searchKind{kind: "limit"}
	sCursor  = searchKind{kind: "cursor"}
	sBool    = searchKind{kind: "bool"}
	sAuditET = searchKind{kind: "audit_entity_type"}
	sPic     = searchKind{kind: "pic"}
)

func sEnum(values ...string) searchKind { return searchKind{kind: "enum", enum: values} }

var sOriginArea = sEnum("tasks", "division", "reviews", "workload", "overview", "overdue-tasks", "projects",
	"project-durations", "org", "users", "audit", "knowledge")

type tabRoute struct {
	params      []string
	search      map[string]searchKind
	titleSearch string
}

func listSearch(m map[string]searchKind) map[string]searchKind {
	out := map[string]searchKind{"cursor": sCursor, "limit": sLimit}
	for k, v := range m {
		out[k] = v
	}
	return out
}

var workspaceTabRoutes = map[gen.WorkspaceTabRouteId]tabRoute{
	"/_app/": {},
	"/_app/tasks/": {search: map[string]searchKind{"due": sEnum("overdue", "today", "week", "none"), "pic": sPic, "label": sUUID,
		"project": sUUID, "division": sUUID, "new": sEnum("task"), "division_id": sUUID}},
	"/_app/workload":          {search: map[string]searchKind{"division_id": sUUID, "week": sWeek}},
	"/_app/project-durations": {search: map[string]searchKind{"division_id": sUUID, "from": sDate, "to": sDate}},
	"/_app/overview/":         {search: listSearch(map[string]searchKind{"year": sYear, "division": sUUID}), titleSearch: "division"},
	"/_app/division/": {search: listSearch(map[string]searchKind{
		"division": sUUID, "year": sYear, "risk": sEnum("on_track", "at_risk", "late", "not_measured"), "mission": sUUID,
		"new": sEnum("objective"), "edit": sUUID, "about": sEnum("edit", "mission"),
		"rename": sEnum("division"), "supervisors": sEnum("edit"), "from": sOriginArea}), titleSearch: "division"},
	"/_app/division/members": {search: listSearch(map[string]searchKind{
		"division": sUUID, "year": sYear, "about": sEnum("edit", "mission"),
		"rename": sEnum("division"), "supervisors": sEnum("edit"), "from": sOriginArea}), titleSearch: "division"},
	"/_app/division/kpis": {search: listSearch(map[string]searchKind{
		"division": sUUID, "year": sYear, "risk": sEnum("on_track", "at_risk", "late", "not_measured"),
		"about": sEnum("edit", "mission"), "rename": sEnum("division"), "supervisors": sEnum("edit"),
		"view": sEnum("periods"), "needs_checkin": sBool, "from": sOriginArea}), titleSearch: "division"},
	"/_app/division/import":        {search: map[string]searchKind{"division": sUUID, "year": sYear}, titleSearch: "division"},
	"/_app/overview/overdue-tasks": {search: listSearch(map[string]searchKind{"division": sUUID}), titleSearch: "division"},
	"/_app/objectives/$objectiveId/": {params: []string{"objectiveId"}, search: map[string]searchKind{
		"from": sOriginArea, "edit": sEnum("objective"), "people": sEnum("edit"), "actual": sUUID, "task": sUUID,
		"kpis": sEnum("all"), "kpi": sUUID, "checkin": sEnum("new")}},
	"/_app/objectives/$objectiveId/kpis/new":         {params: []string{"objectiveId"}},
	"/_app/objectives/$objectiveId/kpis/$kpiId/edit": {params: []string{"objectiveId", "kpiId"}},
	"/_app/kpis/$kpiId": {params: []string{"kpiId"}, search: map[string]searchKind{
		"checkin": sEnum("new", "edit"), "period": sDate, "task": sEnum("new"), "from": sOriginArea}},
	"/_app/projects/": {search: listSearch(map[string]searchKind{
		"status": sEnum("active", "completed", "cancelled"), "risk": sEnum("on_track", "at_risk", "late"), "division_id": sUUID,
		"from": sOriginArea})},
	"/_app/projects/new": {search: map[string]searchKind{"template": sUUID}},
	"/_app/projects/$projectId": {params: []string{"projectId"}, search: listSearch(map[string]searchKind{
		"edit": sEnum("project"), "people": sEnum("edit"), "new": sEnum("task"), "tasks": sEnum("all"), "from": sOriginArea})},
	"/_app/projects/$projectId_/edit":           {params: []string{"projectId"}},
	"/_app/projects/templates/":                 {search: listSearch(map[string]searchKind{"template": sUUID})},
	"/_app/projects/templates/new":              {},
	"/_app/projects/templates/$templateId/":     {params: []string{"templateId"}, search: map[string]searchKind{"tasks": sEnum("all")}},
	"/_app/projects/templates/$templateId/edit": {params: []string{"templateId"}},
	"/_app/tasks/$taskId":                       {params: []string{"taskId"}, search: map[string]searchKind{"edit": sEnum("details", "planning"), "from": sOriginArea}},
	"/_app/reviews/":                            {search: listSearch(map[string]searchKind{"status": sEnum("pending", "decided")})},
	"/_app/reviews/$reviewId":                   {params: []string{"reviewId"}, search: map[string]searchKind{"from": sOriginArea}},
	"/_app/knowledge/": {search: listSearch(map[string]searchKind{
		"kind": sEnum("sop", "guide", "reference", "note"), "division_id": sUUID, "from": sOriginArea})},
	"/_app/knowledge/new":      {},
	"/_app/knowledge/$id/":     {params: []string{"id"}, search: map[string]searchKind{"from": sOriginArea}},
	"/_app/knowledge/$id/edit": {params: []string{"id"}},
	"/_app/org/":               {search: listSearch(map[string]searchKind{"new": sEnum("division")})},
	"/_app/org/divisions/$divisionId/": {params: []string{"divisionId"}, search: listSearch(map[string]searchKind{
		"new": sEnum("team"), "team": sUUID, "supervisors": sEnum("edit"), "about": sEnum("edit", "mission"),
		"rename": sEnum("division"), "from": sOriginArea})},
	"/_app/org/settings":                   {},
	"/_app/settings":                       {},
	"/_app/org/divisions/$divisionId/edit": {params: []string{"divisionId"}},
	"/_app/users": {search: listSearch(map[string]searchKind{
		"role": sEnum("admin", "manager", "supervisor", "staff"), "status": sEnum("active", "disabled"),
		"division_id": sUUID, "ecopa_linked": sBool, "new": sEnum("user")})},
	"/_app/audit": {search: listSearch(map[string]searchKind{
		"entity_type": sAuditET, "entity_id": sUUID, "actor_id": sUUID, "from": sDate, "to": sDate, "event": sUUID})},
	"/_app/platform/ecopa":      {search: listSearch(nil)},
	"/_app/platform/ecopa/":     {},
	"/_app/platform/ecopa/sync": {search: listSearch(nil)},
}

var (
	isoWeekRe = regexp.MustCompile(`^\d{4}-W(?:0[1-9]|[1-4]\d|5[0-3])$`)
	cursorRe  = regexp.MustCompile(`^[A-Za-z0-9_-]{1,512}$`)
)

func checkSearchValue(k searchKind, v any) (any, string, string) {
	switch k.kind {
	case "bool":
		if b, ok := v.(bool); ok {
			return b, "", ""
		}
		return nil, "invalid_type", "Must be a boolean."
	case "year", "limit":
		f, ok := v.(float64)
		if !ok || f != math.Trunc(f) || math.IsInf(f, 0) {
			return nil, "invalid_type", "Must be an integer."
		}
		lo, hi := 2000.0, 2100.0
		if k.kind == "limit" {
			lo, hi = 1, 100
		}
		if f < lo || f > hi {
			return nil, "out_of_range", "Out of range."
		}
		return int64(f), "", ""
	}
	s, ok := v.(string)
	if !ok {
		return nil, "invalid_type", "Must be a string."
	}
	if k.kind == "pic" {
		if s == "none" {
			return s, "", ""
		}
		k = sUUID
	}
	switch k.kind {
	case "uuid":
		u, err := uuid.Parse(s)
		if err != nil || u == (uuid.UUID{}) {
			return nil, "invalid_format", "Must be a UUID."
		}
		return u.String(), "", ""
	case "date":
		if len(s) != 10 {
			return nil, "invalid_format", "Must be a date (YYYY-MM-DD)."
		}
		if _, err := time.Parse(time.DateOnly, s); err != nil {
			return nil, "invalid_format", "Must be a date (YYYY-MM-DD)."
		}
		return s, "", ""
	case "week":
		if !isoWeekRe.MatchString(s) {
			return nil, "invalid_format", "Must be an ISO week (YYYY-Www)."
		}
		return s, "", ""
	case "cursor":
		if !cursorRe.MatchString(s) {
			return nil, "invalid_format", "Must be a list cursor."
		}
		return s, "", ""
	case "audit_entity_type":
		if !gen.AuditEntityType(s).Valid() {
			return nil, "not_allowed", "Unknown entity type."
		}
		return s, "", ""
	case "enum":
		if !slices.Contains(k.enum, s) {
			return nil, "not_allowed", "Value not allowed for this key."
		}
		return s, "", ""
	}
	return nil, "not_allowed", "Value not allowed for this key."
}
