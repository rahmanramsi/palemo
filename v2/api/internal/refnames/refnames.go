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

const MaxName = 200

const maxIDsPerKindLookup = 1000

type Ref struct {
	Kind Kind
	ID   uuid.UUID
}

type Set map[Kind][]uuid.UUID

func (s Set) Add(k Kind, id uuid.UUID) {
	if id == (uuid.UUID{}) || slices.Contains(s[k], id) {
		return
	}
	s[k] = append(s[k], id)
}

type Names map[Ref]string

func (n Names) Get(k Kind, id uuid.UUID) *string {
	if v, ok := n[Ref{k, id}]; ok {
		return &v
	}
	return nil
}

func Resolve(ctx context.Context, qq *q.Queries, p authz.Principal, s Set) (Names, error) {
	out := Names{}
	t := p.TenantID
	for k, ids := range s {
		if len(ids) == 0 {
			continue
		}
		if len(ids) > maxIDsPerKindLookup {
			ids = ids[:maxIDsPerKindLookup]
		}
		put := func(id uuid.UUID, name string) { out[Ref{k, id}] = truncateToMaxName(name) }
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
				res, err := knowledge.ReadResource(p, r.DivisionID, r.AuthorID, r.Status, shares, myTeams)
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

func truncateToMaxName(s string) string {
	if utf8.RuneCountInString(s) <= MaxName {
		return s
	}
	r := []rune(s)
	return string(r[:MaxName-1]) + "…"
}
