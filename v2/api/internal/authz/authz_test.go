package authz

import (
	"testing"
	"uuid"
)

// Table-driven tests for the central rule table (PLAN §7: role/ownership
// that is not entitled → 403; unreadable division → 404).
func TestDecide(t *testing.T) {
	t.Parallel()
	tenant, divA, divB := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	self := uuid.NewV7()
	other := uuid.NewV7()
	p := func(role Role, sup, member []uuid.UUID) Principal {
		return Principal{TenantID: tenant, UserID: self, Role: role, SupervisedDivisionIDs: sup, MemberDivisionIDs: member}
	}
	admin := p(RoleAdmin, nil, nil)
	manager := p(RoleManager, nil, nil)
	supA := p(RoleSupervisor, []uuid.UUID{divA}, nil)
	staffA := p(RoleStaff, nil, []uuid.UUID{divA})
	staffNone := p(RoleStaff, nil, nil)
	// Demoted supervisor whose division_supervisors row survived a race:
	// the stale row grants neither supervision nor visibility.
	staleSup := p(RoleStaff, []uuid.UUID{divA}, nil)
	inA := Resource{DivisionID: divA}
	inB := Resource{DivisionID: divB}

	tests := []struct {
		name string
		p    Principal
		a    Action
		r    Resource
		want Effect
		code string
	}{
		// Administration: admin only, 403 for others.
		{"admin lists users", admin, ActionUserList, Resource{}, Allow, ""},
		{"manager lists users", manager, ActionUserList, Resource{}, Deny, CodeForbidden},
		{"staff lists users", staffA, ActionUserList, Resource{}, Deny, CodeForbidden},
		{"supervisor creates user", supA, ActionUserCreate, Resource{}, Deny, CodeForbidden},
		{"manager updates tenant", manager, ActionTenantUpdate, Resource{}, Deny, CodeForbidden},
		{"admin updates tenant", admin, ActionTenantUpdate, Resource{}, Allow, ""},
		{"staff revokes sessions", staffA, ActionUserRevokeSessions, Resource{UserID: other}, Deny, CodeForbidden},
		{"supervisor creates division", supA, ActionDivisionCreate, Resource{}, Deny, CodeForbidden},
		{"user reads self", staffA, ActionUserRead, Resource{UserID: self}, Allow, ""},
		{"user reads other", staffA, ActionUserRead, Resource{UserID: other}, Deny, CodeForbidden},
		{"anyone lists people", staffNone, ActionPeopleList, Resource{}, Allow, ""},
		{"anyone reads tenant", staffNone, ActionTenantRead, Resource{}, Allow, ""},

		// Dashboard (Q2) and platform admin (wave 5).
		{"staff views dashboard", staffA, ActionDashboardView, Resource{}, Deny, CodeForbidden},
		{"supervisor views dashboard", supA, ActionDashboardView, Resource{}, Allow, ""},
		{"supervisor dashboard own division", supA, ActionDashboardDivision, inA, Allow, ""},
		{"supervisor dashboard other division", supA, ActionDashboardDivision, inB, Hide, ""},
		{"staff member dashboard division", staffA, ActionDashboardDivision, inA, Deny, CodeForbidden},
		{"manager dashboard any division", manager, ActionDashboardDivision, inB, Allow, ""},
		{"tenant admin without platform_admin", admin, ActionPlatformRead, Resource{}, Deny, CodePlatformAdminRequired},
		{"platform admin staff", Principal{TenantID: tenant, UserID: self, Role: RoleStaff, PlatformAdmin: true}, ActionPlatformWrite, Resource{}, Allow, ""},
		{"platform admin gets no division", Principal{TenantID: tenant, UserID: self, Role: RoleStaff, PlatformAdmin: true}, ActionDivisionRead, inB, Hide, ""},

		{"stale supervisor row (staff) writes objective", staleSup, ActionObjectiveWrite, inA, Hide, ""},
		{"stale supervisor row (staff) reads division", staleSup, ActionDivisionRead, inA, Hide, ""},

		// Read visibility (G2).
		{"manager reads any division", manager, ActionDivisionRead, inB, Allow, ""},
		{"admin reads any division", admin, ActionTaskRead, inB, Allow, ""},
		{"supervisor reads own division", supA, ActionObjectiveRead, inA, Allow, ""},
		{"supervisor reads other division", supA, ActionObjectiveRead, inB, Hide, ""},
		{"staff member reads division", staffA, ActionDivisionRead, inA, Allow, ""},
		{"staff reads other division", staffA, ActionTaskRead, inB, Hide, ""},
		{"staff without team reads", staffNone, ActionDivisionRead, inA, Hide, ""},
		{"scoped action without division fails closed", admin, ActionDivisionRead, Resource{}, Deny, CodeForbidden},
		{"assignee reads task outside membership", staffNone, ActionTaskRead, Resource{DivisionID: divB, IsAssignee: true}, Allow, ""},

		// Structure changes: admin; unreadable → 404 before 403.
		{"admin sets supervisors", admin, ActionDivisionSetSupervisors, inA, Allow, ""},
		{"supervisor sets supervisors own", supA, ActionDivisionSetSupervisors, inA, Deny, CodeForbidden},
		{"staff sets supervisors other", staffA, ActionDivisionSetSupervisors, inB, Hide, ""},
		{"manager creates team", manager, ActionTeamCreate, inA, Deny, CodeForbidden},
		{"supervisor renames own division", supA, ActionDivisionRename, inA, Deny, CodeForbidden},

		// Vision/mission, objectives, KPIs (J-V0, Q5).
		{"supervisor updates own profile", supA, ActionDivisionUpdateProfile, inA, Allow, ""},
		{"supervisor updates other profile", supA, ActionDivisionUpdateProfile, inB, Hide, ""},
		{"manager writes objective", manager, ActionObjectiveWrite, inB, Allow, ""},
		{"staff writes objective", staffA, ActionObjectiveWrite, inA, Deny, CodeForbidden},
		{"staff writes kpi", staffA, ActionKpiWrite, inA, Deny, CodeForbidden},
		{"PIC updates actual", staffA, ActionKpiUpdateActual, Resource{DivisionID: divA, IsPIC: true}, Allow, ""},
		{"non-PIC staff updates actual", staffA, ActionKpiUpdateActual, inA, Deny, CodeForbidden},
		{"supervisor of other division writes kpi", supA, ActionKpiWrite, inB, Hide, ""},
		{"supervisor writes past-year objective", supA, ActionObjectiveWrite, Resource{DivisionID: divA, PastYear: true}, Deny, CodeObjectiveYearClosed},
		{"manager writes past-year kpi", manager, ActionKpiWrite, Resource{DivisionID: divA, PastYear: true}, Deny, CodeObjectiveYearClosed},
		{"PIC updates past-year actual", staffA, ActionKpiUpdateActual, Resource{DivisionID: divA, IsPIC: true, PastYear: true}, Deny, CodeObjectiveYearClosed},
		// KPI knowledge links (api-gaps-3 #2): editors (past-year rule) or the PIC (any year).
		{"PIC links knowledge", staffA, ActionKpiLinkKnowledge, Resource{DivisionID: divA, IsPIC: true}, Allow, ""},
		{"PIC links knowledge past year", staffA, ActionKpiLinkKnowledge, Resource{DivisionID: divA, IsPIC: true, PastYear: true}, Allow, ""},
		{"PIC links knowledge other division", staffNone, ActionKpiLinkKnowledge, Resource{DivisionID: divB, IsPIC: true}, Allow, ""},
		{"staff links knowledge not PIC", staffA, ActionKpiLinkKnowledge, inA, Deny, CodeForbidden},
		{"staff links knowledge unreadable", staffA, ActionKpiLinkKnowledge, inB, Hide, ""},
		{"supervisor links knowledge", supA, ActionKpiLinkKnowledge, inA, Allow, ""},
		{"supervisor links knowledge past year", supA, ActionKpiLinkKnowledge, Resource{DivisionID: divA, PastYear: true}, Deny, CodeObjectiveYearClosed},
		{"staff past-year objective stays plain 403", staffA, ActionObjectiveWrite, Resource{DivisionID: divA, PastYear: true}, Deny, CodeForbidden},
		{"admin writes past-year objective", admin, ActionObjectiveWrite, Resource{DivisionID: divA, PastYear: true}, Allow, ""},

		// Project templates (J-M2): manager and admin.
		{"manager creates template", manager, ActionTemplateWrite, Resource{}, Allow, ""},
		{"supervisor creates template", supA, ActionTemplateWrite, Resource{}, Deny, CodeForbidden},
		{"staff creates template", staffA, ActionTemplateWrite, Resource{}, Deny, CodeForbidden},

		// Projects/tasks (Q6).
		{"member creates project", staffA, ActionProjectCreate, inA, Allow, ""},
		{"admin creates project", admin, ActionProjectCreate, inA, Deny, CodeForbidden},
		{"admin member creates project", Principal{TenantID: tenant, UserID: self, Role: RoleAdmin, MemberDivisionIDs: []uuid.UUID{divA}}, ActionProjectCreate, inA, Deny, CodeForbidden},
		{"admin creates task", admin, ActionTaskCreate, inA, Allow, ""},
		{"supervisor creates task in own division", supA, ActionTaskCreate, inA, Allow, ""},
		{"supervisor creates task in other division", supA, ActionTaskCreate, inB, Hide, ""},
		{"non-member creates project", staffA, ActionProjectCreate, inB, Hide, ""},
		{"staff updates others' task", staffA, ActionTaskUpdate, inA, Deny, CodeForbidden},
		{"assignee updates task", staffA, ActionTaskUpdate, Resource{DivisionID: divA, IsAssignee: true}, Allow, ""},
		{"assignee submits", staffA, ActionTaskSubmit, Resource{DivisionID: divA, IsAssignee: true}, Allow, ""},
		{"staff submits others' task", staffA, ActionTaskSubmit, inA, Deny, CodeForbidden},

		// Reviews (Q4): self-review and non-reviewers are refused.
		{"self review", supA, ActionReviewDecide, Resource{DivisionID: divA, IsAssignee: true, IsReviewer: true}, Deny, CodeSelfReviewForbidden},
		{"not a reviewer", supA, ActionReviewDecide, inA, Deny, CodeNotAReviewer},
		{"eligible reviewer", manager, ActionReviewDecide, Resource{DivisionID: divB, IsReviewer: true}, Allow, ""},
		{"submitter decides own submission", manager, ActionReviewDecide, Resource{DivisionID: divB, IsSubmitter: true, IsReviewer: true}, Deny, CodeSelfReviewForbidden},
		{"designated reviewer outside division reads review", staffNone, ActionReviewRead, Resource{DivisionID: divB, IsReviewer: true}, Allow, ""},
		{"stranger reads review", staffA, ActionReviewRead, inB, Hide, ""},

		// Timer (phase 4): assignee only.
		{"assignee starts timer", staffNone, ActionTimeStart, Resource{DivisionID: divB, IsAssignee: true}, Allow, ""},
		{"supervisor starts timer on others' task", supA, ActionTimeStart, inA, Deny, CodeTimerNotAssignee},

		// Knowledge (phase 6): own read predicate.
		{"shared reader reads knowledge", staffA, ActionKnowledgeRead, Resource{DivisionID: divB, IsShared: true}, Allow, ""},
		{"unshared knowledge hidden", staffA, ActionKnowledgeRead, inB, Hide, ""},
		{"shared reader cannot write", staffA, ActionKnowledgeWrite, Resource{DivisionID: divB, IsShared: true}, Deny, CodeForbidden},
		{"author writes knowledge", staffA, ActionKnowledgeWrite, Resource{DivisionID: divA, IsCreator: true}, Allow, ""},
		{"member creates knowledge", staffA, ActionKnowledgeCreate, inA, Allow, ""},
		{"member edits others' knowledge", staffA, ActionKnowledgeWrite, inA, Deny, CodeForbidden},
		{"supervisor creates knowledge in other division", supA, ActionKnowledgeCreate, inB, Hide, ""},

		// Audit view (J-A3): admin only.
		{"admin lists audit", admin, ActionAuditList, Resource{}, Allow, ""},
		{"manager lists audit", manager, ActionAuditList, Resource{}, Deny, CodeForbidden},

		// Fail closed.
		{"unknown action", admin, Action("nope"), inA, Deny, CodeForbidden},
		{"invalid role", p(Role("root"), nil, nil), ActionMeRead, Resource{}, Deny, CodeForbidden},
		{"zero principal", Principal{}, ActionMeRead, Resource{}, Deny, CodeForbidden},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			got := Decide(tc.p, tc.a, tc.r)
			if got.Effect != tc.want || (tc.want == Deny && got.Code != tc.code) {
				t.Fatalf("Decide(%s, %s) = %+v, want effect %d code %q", tc.p.Role, tc.a, got, tc.want, tc.code)
			}
		})
	}
}

func TestReadableDivisions(t *testing.T) {
	t.Parallel()
	a, b := uuid.NewV7(), uuid.NewV7()
	if f := ReadableDivisions(Principal{Role: RoleManager}); !f.All {
		t.Fatal("manager must see all divisions")
	}
	f := ReadableDivisions(Principal{Role: RoleSupervisor, SupervisedDivisionIDs: []uuid.UUID{a}, MemberDivisionIDs: []uuid.UUID{a, b}})
	if f.All || len(f.IDs) != 2 {
		t.Fatalf("filter = %+v, want exactly {a, b}", f)
	}
	if _, ok := f.Intersect(uuid.NewV7()); ok {
		t.Fatal("intersect with an unreadable division must fail")
	}
	if f := ReadableDivisions(Principal{Role: RoleStaff}); f.All || f.IDs == nil || len(f.IDs) != 0 {
		t.Fatalf("staff without teams: %+v, want empty non-nil set", f)
	}
}

// Every policy action is one Decide knows (no silent default-deny typos).
func TestPoliciesUseKnownActions(t *testing.T) {
	t.Parallel()
	// PlatformAdmin: platform actions need the instance flag, not a tenant role.
	admin := Principal{TenantID: uuid.NewV7(), UserID: uuid.NewV7(), Role: RoleAdmin, PlatformAdmin: true}
	for id, p := range Policies {
		res := Resource{DivisionID: uuid.NewV7(), UserID: admin.UserID, IsReviewer: true}
		if p.Action == ActionTimeStart {
			res.IsAssignee = true // only the assignee tracks time
		}
		who := admin
		if p.Action == ActionProjectCreate {
			who.Role = RoleManager // owner decision 2026-12-13 #1: admins do not create projects
		}
		if d := Decide(who, p.Action, res); !d.Allowed() {
			t.Errorf("%s: admin is denied %s (%+v); unknown action?", id, p.Action, d)
		}
	}
}

// Archived divisions (000034): write actions → 409 division_archived, but
// only after the 404/403 rules (the archive state is never revealed to a
// caller without the right); reads, the division dashboard and
// archive/unarchive stay allowed; Require records the written division for
// the in-transaction re-check.
func TestDecideArchivedDivision(t *testing.T) {
	t.Parallel()
	tenant, divA, divB, self := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	archived := []uuid.UUID{divA}
	admin := Principal{TenantID: tenant, UserID: self, Role: RoleAdmin, ArchivedDivisionIDs: archived}
	staffA := Principal{TenantID: tenant, UserID: self, Role: RoleStaff, MemberDivisionIDs: []uuid.UUID{divA}, ArchivedDivisionIDs: archived}
	staffB := Principal{TenantID: tenant, UserID: self, Role: RoleStaff, MemberDivisionIDs: []uuid.UUID{divB}, ArchivedDivisionIDs: archived}
	inA := Resource{DivisionID: divA}
	for _, c := range []struct {
		name string
		p    Principal
		a    Action
		r    Resource
		want Effect
		code string
	}{
		{"admin rename archived", admin, ActionDivisionRename, inA, Conflict, CodeDivisionArchived},
		{"admin objective write", admin, ActionObjectiveWrite, inA, Conflict, CodeDivisionArchived},
		{"member task create", staffA, ActionTaskCreate, inA, Conflict, CodeDivisionArchived},
		{"PIC check-in", staffA, ActionKpiUpdateActual, Resource{DivisionID: divA, IsPIC: true}, Conflict, CodeDivisionArchived},
		{"assignee timer start", staffA, ActionTimeStart, Resource{DivisionID: divA, IsAssignee: true}, Conflict, CodeDivisionArchived},
		{"member knowledge create", staffA, ActionKnowledgeCreate, inA, Conflict, CodeDivisionArchived},
		{"member not entitled stays 403", staffA, ActionObjectiveWrite, inA, Deny, CodeForbidden},
		{"unreadable stays 404", staffB, ActionTaskCreate, inA, Hide, ""},
		{"member reads", staffA, ActionTaskRead, inA, Allow, ""},
		{"admin dashboard", admin, ActionDashboardDivision, inA, Allow, ""},
		{"admin unarchive", admin, ActionDivisionArchive, inA, Allow, ""},
		{"other division unaffected", staffB, ActionTaskCreate, Resource{DivisionID: divB}, Allow, ""},
	} {
		d := Decide(c.p, c.a, c.r)
		if d.Effect != c.want || (c.code != "" && d.Code != c.code) {
			t.Errorf("%s: %+v, want effect %d code %q", c.name, d, c.want, c.code)
		}
	}
	if f := DivisionFlags(staffA, divA); f.CanCreateTask || f.CanCreateKnowledge {
		t.Errorf("flags of an archived division = %+v", f)
	}
	if f := DivisionFlags(admin, divA); !f.CanArchive || f.CanEdit || !f.CanViewDashboard {
		t.Errorf("admin flags of an archived division = %+v", f)
	}
	if p := admin.WithDivisionArchived(divA, false); p.DivisionArchived(divA) || !admin.DivisionArchived(divA) {
		t.Error("WithDivisionArchived must return a modified copy")
	}

	// Require records only allowed division write actions.
	active := Principal{TenantID: tenant, UserID: self, Role: RoleAdmin}
	ctx := WithCheck(WithPrincipal(t.Context(), active), &Check{})
	_ = Require(ctx, ActionTaskRead, Resource{DivisionID: divA})
	_ = Require(ctx, ActionDivisionArchive, Resource{DivisionID: divA})
	if got := WrittenDivisions(ctx); len(got) != 0 {
		t.Fatalf("reads/archive recorded %v", got)
	}
	_ = Require(ctx, ActionObjectiveWrite, Resource{DivisionID: divB})
	_ = Require(ctx, ActionTaskCreate, Resource{DivisionID: divB})
	if got := WrittenDivisions(ctx); len(got) != 1 || got[0] != divB {
		t.Fatalf("recorded %v, want [divB]", got)
	}
}
