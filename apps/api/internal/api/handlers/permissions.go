package handlers

import (
	"context"
	"slices"
	"time"
	"uuid"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/knowledge"
	"github.com/palemo/palemo/api/internal/objectives"
	"github.com/palemo/palemo/api/internal/progress"
	"github.com/palemo/palemo/api/internal/projects"
	"github.com/palemo/palemo/api/internal/reviews"
	"github.com/palemo/palemo/api/internal/tasks"
)

func caller(ctx context.Context) (authz.Principal, bool) { return authz.PrincipalFrom(ctx) }

func projPerms(p authz.Principal, pr projects.Project) *gen.ProjectPermissions {
	f := authz.ProjectFlags(p, authz.Resource{DivisionID: pr.DivisionID, IsCreator: pr.CreatedBy == p.UserID},
		authz.ProjectState{Status: pr.Status, CompletionBlocked: pr.CompletionBlocked})
	return &gen.ProjectPermissions{CanEdit: f.CanEdit, CanDelete: f.CanDelete,
		CanManagePeople: f.CanManagePeople, CanCreateTasks: f.CanCreateTasks, CanComplete: f.CanComplete, CanReopen: f.CanReopen}
}

func objPerms(p authz.Principal, o objectives.Objective, today time.Time) *gen.ObjectivePermissions {
	f := authz.ObjectiveFlags(p, authz.Resource{DivisionID: o.DivisionID, PastYear: progress.IsPastYear(int(o.Year), today)})
	return &gen.ObjectivePermissions{CanEdit: f.CanEdit, CanDelete: f.CanDelete, CanManagePeople: f.CanManagePeople,
		CanManageKpis: f.CanManageKpis, CanManageWeights: f.CanManageWeights}
}

func kpiResource(p authz.Principal, k objectives.KPI) authz.Resource {
	return authz.Resource{DivisionID: k.DivisionID, PastYear: k.PastYear, IsPIC: k.PicID != nil && *k.PicID == p.UserID ||
		slices.ContainsFunc(k.PICs, func(pic objectives.KpiPic) bool { return pic.ID == p.UserID })}
}

func kpiPerms(p authz.Principal, k objectives.KPI) *gen.KpiPermissions {
	f := authz.KpiFlags(p, kpiResource(p, k), authz.KpiState{Checkins: k.Source == progress.SourceCheckins, ActualsClosed: k.ActualsClosed})
	return &gen.KpiPermissions{CanEdit: f.CanEdit, CanDelete: f.CanDelete, CanCheckin: f.CanCheckin, CanGiveFeedback: f.CanGiveFeedback,
		CanCreateTasks: f.CanCreateTasks}
}

func taskPerms(p authz.Principal, t tasks.Task) *gen.TaskPermissions {
	closed := t.ProjectStatus != nil && authz.ProjectStatusClosed(*t.ProjectStatus)
	var kpi *authz.Resource
	if t.Kpi != nil {
		kpi = &authz.Resource{DivisionID: t.Kpi.DivisionID, PastYear: t.Kpi.PastYear,
			IsPIC: (t.Kpi.PicID != nil && *t.Kpi.PicID == p.UserID) || slices.Contains(t.Kpi.PicIDs, p.UserID)}
	}
	f := authz.TaskFlags(p, authz.Resource{DivisionID: t.DivisionID, IsCreator: t.CreatedBy == p.UserID,
		IsAssignee: t.IsAssignee(p.UserID), WasAssignee: t.CallerWasPIC, IsTeamMember: t.TeamMember(p)},
		authz.TaskState{Status: t.Status, ProjectClosed: closed, Kpi: kpi,
			ReviewRequired: t.ReviewRequired,
			Archived:       t.ArchivedAt != nil, HasSubtasks: t.HasSubtasks,
			IsSubtask: t.ParentTaskID != nil, KpiGone: t.KpiID != nil && t.Kpi == nil,
			ReviewRequiredBySelf: t.ReviewRequiredBy != nil && *t.ReviewRequiredBy == p.UserID})
	targets := []gen.TaskStatus{}
	if f.CanMove {
		for _, s := range tasks.MoveTargets(t.Status) {
			targets = append(targets, gen.TaskStatus(s))
		}
	}
	return &gen.TaskPermissions{CanEdit: f.CanEdit, CanChangeStatus: f.CanChangeStatus, CanSubmit: f.CanSubmit,
		CanDelete: f.CanDelete, CanTrackTime: f.CanTrackTime, CanSetReviewers: f.CanSetReviewers,
		CanMove: f.CanMove, CanChangeReviewRequired: f.CanChangeReviewRequired, MoveTargets: targets,
		CanCreateSubtask: canCreateSubtask(p, t, kpi, closed), CanSetParent: f.CanSetParent,
		CanLabel: f.CanLabel, CanArchive: f.CanArchive, CanChangeContext: f.CanChangeContext}
}

func canCreateSubtask(p authz.Principal, t tasks.Task, kpi *authz.Resource, projectClosed bool) bool {
	switch {
	case t.ParentTaskID != nil || projectClosed:
		return false
	case t.KpiID != nil:
		return kpi != nil && authz.Can(p, authz.ActionTaskLinkKpi, *kpi)
	}
	return authz.Can(p, authz.ActionTaskCreate, authz.Resource{DivisionID: t.DivisionID})
}

func knowPerms(i knowledge.Item) *gen.KnowledgePermissions {
	return &gen.KnowledgePermissions{CanEdit: i.CanEdit, CanDelete: i.CanEdit, CanComment: i.CanComment}
}

func reviewPerms(p authz.Principal, r reviews.Review, currentAssignee *uuid.UUID) *gen.ReviewPermissions {
	f := reviews.Flags(p, r, currentAssignee)
	return &gen.ReviewPermissions{CanDecide: f.CanDecide, CanApprove: f.CanApprove}
}
