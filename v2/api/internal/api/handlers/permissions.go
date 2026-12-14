package handlers

import (
	"context"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/knowledge"
	"github.com/palemo/palemo/v2/api/internal/objectives"
	"github.com/palemo/palemo/v2/api/internal/progress"
	"github.com/palemo/palemo/v2/api/internal/projects"
	"github.com/palemo/palemo/v2/api/internal/reviews"
	"github.com/palemo/palemo/v2/api/internal/tasks"
)

// Per-resource permission flags (openapi *Permissions, gap W3-1). Display
// hints only: every flag is authz.Decide (authz/permissions.go) on the same
// Resource the mutation checks, built from facts already loaded with the
// resource (no extra query per row). The server still authorizes every
// mutation. Without a principal (should not happen behind auth) flags are
// omitted.

func caller(ctx context.Context) (authz.Principal, bool) { return authz.PrincipalFrom(ctx) }

func projPerms(p authz.Principal, pr projects.Project) *gen.ProjectPermissions {
	f := authz.ProjectFlags(p, authz.Resource{DivisionID: pr.DivisionID, IsCreator: pr.CreatedBy == p.UserID},
		authz.ProjectState{Status: pr.Status, CompletionBlocked: pr.CompletionBlocked})
	return &gen.ProjectPermissions{CanEdit: f.CanEdit, CanDelete: f.CanDelete,
		CanManagePeople: f.CanManagePeople, CanCreateTasks: f.CanCreateTasks, CanComplete: f.CanComplete, CanReopen: f.CanReopen,
		CanLinkKnowledge: f.CanLinkKnowledge}
}

func objPerms(p authz.Principal, o objectives.Objective, today time.Time) *gen.ObjectivePermissions {
	f := authz.ObjectiveFlags(p, authz.Resource{DivisionID: o.DivisionID, PastYear: progress.IsPastYear(int(o.Year), today)})
	return &gen.ObjectivePermissions{CanEdit: f.CanEdit, CanDelete: f.CanDelete, CanManagePeople: f.CanManagePeople,
		CanManageKpis: f.CanManageKpis, CanManageWeights: f.CanManageWeights, CanLinkKnowledge: f.CanLinkKnowledge}
}

func kpiPerms(p authz.Principal, k objectives.KPI) *gen.KpiPermissions {
	f := authz.KpiFlagsSource(p, authz.Resource{DivisionID: k.DivisionID, PastYear: k.PastYear,
		IsPIC: k.PicID != nil && *k.PicID == p.UserID}, k.Source == progress.SourceManual, k.Source == progress.SourceCheckins)
	return &gen.KpiPermissions{CanEdit: f.CanEdit, CanUpdateActual: f.CanUpdateActual, CanDelete: f.CanDelete,
		CanLinkKnowledge: f.CanLinkKnowledge, CanCheckin: f.CanCheckin}
}

func taskPerms(p authz.Principal, t tasks.Task) *gen.TaskPermissions {
	closed := t.ProjectStatus != nil && authz.ProjectStatusClosed(*t.ProjectStatus)
	var kpi *authz.Resource
	if t.Kpi != nil {
		kpi = &authz.Resource{DivisionID: t.Kpi.DivisionID, PastYear: t.Kpi.PastYear,
			IsPIC: t.Kpi.PicID != nil && *t.Kpi.PicID == p.UserID}
	}
	f := authz.TaskFlags(p, authz.Resource{DivisionID: t.DivisionID, IsCreator: t.CreatedBy == p.UserID,
		IsAssignee: t.AssigneeID != nil && *t.AssigneeID == p.UserID},
		authz.TaskState{Status: t.Status, HasAssignee: t.AssigneeID != nil, ProjectClosed: closed, Kpi: kpi})
	return &gen.TaskPermissions{CanEdit: f.CanEdit, CanChangeStatus: f.CanChangeStatus, CanSubmit: f.CanSubmit,
		CanDelete: f.CanDelete, CanManageChecklist: f.CanManageChecklist, CanTrackTime: f.CanTrackTime,
		CanLinkKnowledge: f.CanLinkKnowledge}
}

// knowPerms reuses Item.CanEdit: the knowledge service already computed
// Decide(ActionKnowledgeWrite) on the full Resource (incl. IsShared, which
// needs the shares); delete uses the same action.
func knowPerms(i knowledge.Item) *gen.KnowledgePermissions {
	return &gen.KnowledgePermissions{CanEdit: i.CanEdit, CanDelete: i.CanEdit}
}

func reviewPerms(p authz.Principal, r reviews.Review, currentAssignee *uuid.UUID) *gen.ReviewPermissions {
	f := reviews.Flags(p, r, currentAssignee)
	return &gen.ReviewPermissions{CanDecide: f.CanDecide, CanApprove: f.CanApprove}
}
