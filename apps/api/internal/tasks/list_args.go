package tasks

import (
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/authz"
)

func NormalizeStatuses(in []string) []string {
	out := slices.Clone(in)
	slices.SortFunc(out, func(a, b string) int { return slices.Index(allStatuses, a) - slices.Index(allStatuses, b) })
	return slices.Compact(out)
}

func statusKey(statuses []string) string {
	sorted := slices.Clone(statuses)
	slices.Sort(sorted)
	return strings.Join(slices.Compact(sorted), ",")
}

func statusRank(status string) int { return slices.Index(allStatuses, status) }

func overdueTo(today time.Time) pgtype.Date { return pgDate(today.AddDate(0, 0, -1)) }

func listArgs(f ListFilter, p authz.Principal, divisionID uuid.UUID, ts titleSearch, today time.Time) filterArgs {
	statuses := allStatuses
	if len(f.Statuses) > 0 {
		statuses = f.Statuses
	}
	dueTo := posInf
	if f.Overdue {
		dueTo = overdueTo(today)
	}
	dueFrom, windowTo := negInf, posInf
	if f.Due != "" {
		dueFrom, windowTo = dueWindow(f.Due, pgDate(today))
	}
	var follower *uuid.UUID
	if f.Followed {
		follower = &p.UserID
	}
	openWork := f.Overdue || f.Open
	var rangeFrom, rangeTo pgtype.Date
	if f.Range != nil {
		rangeFrom, rangeTo = pgDate(f.Range.From), pgDate(f.Range.To)
	}
	return filterArgs{
		RangeFrom: rangeFrom, RangeTo: rangeTo, IncludeSubtasks: f.IncludeSubtasks,
		TenantID: p.TenantID, Statuses: statuses, OnlyOpen: openWork || f.Due == DueOverdue,
		ByIds: ts.byIDs, MatchIds: ts.ids, ByText: ts.text, Q: ts.q,
		DivisionID: divisionID, ByKpi: f.KpiID != nil, KpiID: f.KpiID,
		ByProject: f.ProjectID != nil, ProjectID: f.ProjectID, NoProject: f.NoProject,
		ByStandalone: f.Standalone != nil, Standalone: f.Standalone != nil && *f.Standalone,
		OpenWork: openWork, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID,
		Unassigned: f.Unassigned, DueFrom: dueFrom, DueTo: minDate(windowTo, dueTo),
		ByLabel: f.LabelID != nil, LabelID: f.LabelID, ByFollowed: f.Followed, FollowerID: follower,
		ByParent: f.ParentID != nil, ParentID: f.ParentID,
	}
}
