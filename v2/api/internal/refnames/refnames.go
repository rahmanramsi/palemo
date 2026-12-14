// Package refnames resolves display names of records referenced by id for a
// whole response at once: ActivityChange.before_name/after_name and
// WorkspaceTabs.titles. One statement per record type (db/queries/refs.sql),
// never one per id.
//
// A name is returned only when the caller may read the record under the same
// rule as the record's own GET (authz.Can with the same Resource), and only
// for live records; otherwise the id is simply absent from the result, so a
// name never reveals that an unreadable record exists. User display names
// are tenant-wide (as activity actors) and are resolved for any user id of
// the tenant.
package refnames

import (
	"context"
	"slices"
	"unicode/utf8"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/knowledge"
	"github.com/palemo/palemo/v2/api/internal/org"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/reviews"
)

// Kind is a referenced record type.
type Kind string

const (
	User      Kind = "user"
	Objective Kind = "objective"
	KPI       Kind = "kpi"
	Project   Kind = "project"
	Template  Kind = "template"
	Division  Kind = "division"
	Mission   Kind = "mission"
	Task      Kind = "task"
	Team      Kind = "team"
	Review    Kind = "review"
	Knowledge Kind = "knowledge"
)

// MaxName bounds every returned name (contract maxLength 200). Record names
// and titles are already ≤ 200 characters; mission texts are cut.
const MaxName = 200

// maxIDs bounds one lookup (an activity page has at most 50 entries with a
// handful of id fields each; tabs at most 8).
const maxIDs = 1000

// Ref is a referenced record.
type Ref struct {
	Kind Kind
	ID   uuid.UUID
}

// Set collects references, deduplicated per kind.
type Set map[Kind][]uuid.UUID

// Add records a reference (zero ids are ignored).
func (s Set) Add(k Kind, id uuid.UUID) {
	if id == (uuid.UUID{}) || slices.Contains(s[k], id) {
		return
	}
	s[k] = append(s[k], id)
}

// Names maps a readable, live reference to its display name.
type Names map[Ref]string

// Get returns the name of (k, id), or nil when it is unknown, deleted or not
// readable by the caller.
func (n Names) Get(k Kind, id uuid.UUID) *string {
	if v, ok := n[Ref{k, id}]; ok {
		return &v
	}
	return nil
}

// Resolve loads the names of every reference in s that p may read. It runs
// in the caller's tenant transaction (qq).
func Resolve(ctx context.Context, qq *q.Queries, p authz.Principal, s Set) (Names, error) {
	out := Names{}
	t := p.TenantID
	for k, ids := range s {
		if len(ids) == 0 {
			continue
		}
		if len(ids) > maxIDs {
			ids = ids[:maxIDs]
		}
		put := func(id uuid.UUID, name string) { out[Ref{k, id}] = cut(name) }
		switch k {
		case User:
			rows, err := qq.UserNamesByIDs(ctx, q.UserNamesByIDsParams{TenantID: t, Ids: ids})
			if err != nil {
				return nil, err
			}
			for _, r := range rows {
				put(r.ID, r.DisplayName)
			}
		case Objective:
			rows, err := qq.RefObjectives(ctx, q.RefObjectivesParams{TenantID: t, Ids: ids})
			if err != nil {
				return nil, err
			}
			for _, r := range rows {
				if authz.Can(p, authz.ActionObjectiveRead, authz.Resource{DivisionID: r.DivisionID}) {
					put(r.ID, r.Name)
				}
			}
		case KPI:
			rows, err := qq.RefKpis(ctx, q.RefKpisParams{TenantID: t, Ids: ids})
			if err != nil {
				return nil, err
			}
			for _, r := range rows {
				if authz.Can(p, authz.ActionKpiRead, authz.Resource{DivisionID: r.DivisionID,
					IsPIC: r.PicID != nil && *r.PicID == p.UserID}) {
					put(r.ID, r.Name)
				}
			}
		case Project:
			rows, err := qq.RefProjects(ctx, q.RefProjectsParams{TenantID: t, Ids: ids})
			if err != nil {
				return nil, err
			}
			for _, r := range rows {
				if authz.Can(p, authz.ActionProjectRead, authz.Resource{DivisionID: r.DivisionID}) {
					put(r.ID, r.Name)
				}
			}
		case Template:
			if !authz.Can(p, authz.ActionTemplateRead, authz.Resource{}) {
				continue
			}
			rows, err := qq.RefTemplates(ctx, q.RefTemplatesParams{TenantID: t, Ids: ids})
			if err != nil {
				return nil, err
			}
			for _, r := range rows {
				put(r.ID, r.Name)
			}
		case Division:
			rows, err := qq.RefDivisions(ctx, q.RefDivisionsParams{TenantID: t, Ids: ids})
			if err != nil {
				return nil, err
			}
			for _, r := range rows {
				if authz.Can(p, authz.ActionDivisionRead, authz.Resource{DivisionID: r.ID}) {
					put(r.ID, r.Name)
				}
			}
		case Mission:
			rows, err := qq.RefMissions(ctx, q.RefMissionsParams{TenantID: t, Ids: ids})
			if err != nil {
				return nil, err
			}
			for _, r := range rows {
				if authz.Can(p, authz.ActionDivisionRead, authz.Resource{DivisionID: r.DivisionID}) {
					put(r.ID, r.Text)
				}
			}
		case Task:
			rows, err := qq.RefTasks(ctx, q.RefTasksParams{TenantID: t, Ids: ids})
			if err != nil {
				return nil, err
			}
			for _, r := range rows {
				if authz.Can(p, authz.ActionTaskRead, authz.Resource{DivisionID: r.DivisionID,
					IsAssignee: r.AssigneeID != nil && *r.AssigneeID == p.UserID, IsCreator: r.CreatedBy == p.UserID}) {
					put(r.ID, r.Title)
				}
			}
		case Team:
			rows, err := qq.RefTeams(ctx, q.RefTeamsParams{TenantID: t, Ids: ids})
			if err != nil {
				return nil, err
			}
			for _, r := range rows {
				if authz.Can(p, authz.ActionTeamRead, authz.Resource{DivisionID: r.DivisionID}) {
					put(r.ID, r.Name)
				}
			}
		case Review:
			rows, err := qq.RefReviews(ctx, q.RefReviewsParams{TenantID: t, Ids: ids})
			if err != nil {
				return nil, err
			}
			for _, r := range rows {
				rv := reviews.Review{DivisionID: r.DivisionID, AssigneeID: r.AssigneeID,
					SubmittedBy: org.Person{ID: r.SubmittedBy}, Pool: reviews.Pool(r.ReviewerPool)}
				if r.DecidedBy != nil {
					rv.DecidedBy = &org.Person{ID: *r.DecidedBy}
				}
				for _, id := range r.ReviewerIds {
					rv.Reviewers = append(rv.Reviewers, org.Person{ID: id})
				}
				if authz.Can(p, authz.ActionReviewRead, reviews.ReadResource(p, rv, r.TaskAssigneeID)) {
					put(r.ID, r.Title)
				}
			}
		case Knowledge:
			rows, err := qq.RefKnowledge(ctx, q.RefKnowledgeParams{TenantID: t, Ids: ids})
			if err != nil {
				return nil, err
			}
			var teams []uuid.UUID
			loaded := false
			myTeams := func() ([]uuid.UUID, error) {
				if !loaded {
					ts, err := qq.KnowledgeCallerTeams(ctx, q.KnowledgeCallerTeamsParams{TenantID: t, UserID: p.UserID})
					if err != nil {
						return nil, err
					}
					teams, loaded = ts, true
				}
				return teams, nil
			}
			for _, r := range rows {
				shares := make([]knowledge.Share, 0, len(r.ShareDivisionIds)+len(r.ShareTeamIds))
				for _, d := range r.ShareDivisionIds {
					shares = append(shares, knowledge.Share{Type: knowledge.ShareDivision, ID: d})
				}
				for _, tm := range r.ShareTeamIds {
					shares = append(shares, knowledge.Share{Type: knowledge.ShareTeam, ID: tm})
				}
				res, err := knowledge.ReadResource(p, r.DivisionID, r.AuthorID, shares, myTeams)
				if err != nil {
					return nil, err
				}
				if authz.Can(p, authz.ActionKnowledgeRead, res) {
					put(r.ID, r.Title)
				}
			}
		}
	}
	return out, nil
}

// cut shortens s to MaxName characters (runes), ending with "…" when cut.
func cut(s string) string {
	if utf8.RuneCountInString(s) <= MaxName {
		return s
	}
	r := []rune(s)
	return string(r[:MaxName-1]) + "…"
}
