package authz

import (
	"errors"
	"testing"
	"uuid"

	"github.com/palemo/palemo/api/internal/platform/apperr"
)

type matrixCase struct {
	tenant TenantRole
	div    DivisionRole
	same   bool
}

func (c matrixCase) name() string {
	t, d, where := string(c.tenant), string(c.div), "other"
	if t == "" {
		t = "none"
	}
	if d == "" {
		d = "none"
	}
	if c.same {
		where = "same"
	}
	return t + "/" + d + "/" + where
}

func (c matrixCase) admin() bool   { return c.tenant == TenantRoleAdmin }
func (c matrixCase) manager() bool { return c.tenant == TenantRoleManager }
func (c matrixCase) member() bool  { return c.same && c.div != "" }
func (c matrixCase) sup() bool     { return c.same && c.div == DivisionRoleSupervisor }
func (c matrixCase) readable() bool {
	return c.admin() || c.manager() || c.member()
}

func TestDecideMatrix(t *testing.T) {
	t.Parallel()
	tenant, self, divA, divB := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()

	type rule struct {
		a       Action
		r       func(d uuid.UUID) Resource
		allowed func(c matrixCase) bool
	}
	in := func(d uuid.UUID) Resource { return Resource{DivisionID: d} }
	always := func(matrixCase) bool { return true }
	rules := []rule{
		{ActionDivisionRead, in, always},
		{ActionTaskRead, in, always},
		{ActionObjectiveRead, in, always},
		{ActionKpiRead, in, always},
		{ActionProjectRead, in, always},
		{ActionReviewRead, in, always},
		{ActionTaskCreate, in, always},
		{ActionKnowledgeCreate, in, always},
		{ActionObjectiveWrite, in, func(c matrixCase) bool { return c.admin() || c.manager() || c.sup() }},
		{ActionKpiWrite, in, func(c matrixCase) bool { return c.admin() || c.manager() || c.sup() }},
		{ActionKpiFeedback, in, func(c matrixCase) bool { return c.admin() || c.manager() || c.sup() }},
		{ActionLabelWrite, in, func(c matrixCase) bool { return c.admin() || c.manager() || c.sup() }},
		{ActionTaskUpdate, in, always},
		{ActionTaskSetReviewers, in, always},
		{ActionTaskMove, in, always},
		{ActionTaskSubmit, in, always},
		{ActionTaskLinkKpi, in, always},
		{ActionTaskDelete, in, func(c matrixCase) bool { return c.admin() || c.manager() || c.sup() }},
		{ActionTaskTurnOffReview, in, func(c matrixCase) bool { return c.admin() || c.manager() || c.sup() }},
		{ActionSeriesSetReviewers, in, func(c matrixCase) bool { return c.admin() || c.manager() || c.sup() }},
		{ActionTaskSetLabels, in, func(c matrixCase) bool { return c.admin() || c.manager() || c.sup() }},
		{ActionTaskArchive, in, func(c matrixCase) bool { return c.admin() || c.manager() || c.sup() }},
		{ActionTaskMove, func(d uuid.UUID) Resource { return Resource{DivisionID: d, TaskClosed: true} },
			func(c matrixCase) bool { return c.admin() || c.manager() || c.sup() }},
		{ActionTaskSubmit, func(d uuid.UUID) Resource { return Resource{DivisionID: d, TaskClosed: true} },
			func(c matrixCase) bool { return c.admin() || c.manager() || c.sup() }},
		{ActionTaskManage, in, func(c matrixCase) bool { return c.admin() || c.manager() || c.sup() }},
		{ActionProjectSetPeople, in, func(c matrixCase) bool { return c.admin() || c.manager() || c.sup() }},
		{ActionDivisionUpdateProfile, in, func(c matrixCase) bool { return c.admin() || c.manager() || c.sup() }},
		{ActionDashboardDivision, in, func(c matrixCase) bool { return c.admin() || c.manager() || c.sup() }},
		{ActionProjectReopen, in, func(c matrixCase) bool { return c.admin() || c.manager() }},
		{ActionProjectCreate, in, func(c matrixCase) bool { return c.manager() || c.member() }},
		{ActionDivisionRename, in, func(c matrixCase) bool { return c.admin() }},
		{ActionDivisionSetTaskPrefix, in, func(c matrixCase) bool { return c.admin() }},
		{ActionTeamCreate, in, func(c matrixCase) bool { return c.admin() }},
		{ActionDivisionArchive, in, func(c matrixCase) bool { return c.admin() }},
		{ActionDivisionMemberManage, in, func(c matrixCase) bool { return c.admin() || c.sup() }},
		{ActionDivisionMemberManage, func(d uuid.UUID) Resource { return Resource{DivisionID: d, SupervisorChange: true} },
			func(c matrixCase) bool { return c.admin() }},
		{ActionKpiUpdateActual, func(d uuid.UUID) Resource { return Resource{DivisionID: d, IsPIC: true} }, always},
		{ActionTaskSubmit, func(d uuid.UUID) Resource { return Resource{DivisionID: d, IsAssignee: true} }, always},
		{ActionTimeStart, func(d uuid.UUID) Resource { return Resource{DivisionID: d, IsAssignee: true} }, always},
		{ActionReviewDecide, func(d uuid.UUID) Resource { return Resource{DivisionID: d, IsReviewer: true} }, always},
	}
	tenantWide := []struct {
		a       Action
		allowed func(c matrixCase) bool
	}{
		{ActionDashboardOverview, func(c matrixCase) bool { return c.admin() || c.manager() || c.div == DivisionRoleSupervisor }},
		{ActionUserList, func(c matrixCase) bool { return c.admin() }},
		{ActionDivisionCreate, func(c matrixCase) bool { return c.admin() }},
		{ActionMeRead, always},
		{ActionPeopleList, always},
		{ActionSearch, always},
	}

	for _, tr := range []TenantRole{TenantRoleAdmin, TenantRoleManager, TenantRoleNone} {
		for _, dr := range []DivisionRole{DivisionRoleSupervisor, DivisionRoleStaff, ""} {
			for _, same := range []bool{true, false} {
				c := matrixCase{tenant: tr, div: dr, same: same}
				p := Principal{TenantID: tenant, UserID: self, TenantRole: tr}
				if dr != "" {
					p.Memberships = []Membership{{DivisionID: divA, Role: dr}}
				}
				target := divB
				if same {
					target = divA
				}
				t.Run(c.name(), func(t *testing.T) {
					t.Parallel()
					for _, rl := range rules {
						got := Decide(p, rl.a, rl.r(target))
						want := Hide
						if c.readable() {
							want = Deny
							if rl.allowed(c) {
								want = Allow
							}
						}
						if got.Effect != want {
							t.Errorf("%s %+v: effect %d, want %d", rl.a, rl.r(target), got.Effect, want)
						}
						if p.CanReadDivision(target) != c.readable() {
							t.Errorf("CanReadDivision = %v, want %v", !c.readable(), c.readable())
						}
					}
					for _, tw := range tenantWide {
						want := Deny
						if tw.allowed(c) {
							want = Allow
						}
						if got := Decide(p, tw.a, Resource{}); got.Effect != want {
							t.Errorf("%s: effect %d, want %d", tw.a, got.Effect, want)
						}
					}
				})
			}
		}
	}
}

func TestDecide(t *testing.T) {
	t.Parallel()
	tenant, divA, divB := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	self := uuid.NewV7()
	other := uuid.NewV7()
	p := func(tr TenantRole, ms ...Membership) Principal {
		return Principal{TenantID: tenant, UserID: self, TenantRole: tr, Memberships: ms}
	}
	admin := p(TenantRoleAdmin)
	manager := p(TenantRoleManager)
	supA := p(TenantRoleNone, Membership{divA, DivisionRoleSupervisor})
	staffA := p(TenantRoleNone, Membership{divA, DivisionRoleStaff})
	staffNone := p(TenantRoleNone)
	supAStaffB := p(TenantRoleNone, Membership{divA, DivisionRoleSupervisor}, Membership{divB, DivisionRoleStaff})
	adminStaffA := p(TenantRoleAdmin, Membership{divA, DivisionRoleStaff})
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
		{"user reads self", staffA, ActionUserRead, Resource{UserID: self}, Allow, ""},
		{"user reads other", staffA, ActionUserRead, Resource{UserID: other}, Deny, CodeForbidden},
		{"no-division user reads tenant", staffNone, ActionTenantRead, Resource{}, Allow, ""},
		{"tenant admin without platform_admin", admin, ActionPlatformRead, Resource{}, Deny, CodePlatformAdminRequired},
		{"platform admin without tenant role", Principal{TenantID: tenant, UserID: self, PlatformAdmin: true}, ActionPlatformWrite, Resource{}, Allow, ""},
		{"platform admin gets no division", Principal{TenantID: tenant, UserID: self, PlatformAdmin: true}, ActionDivisionRead, inB, Hide, ""},
		{"scoped action without division fails closed", admin, ActionDivisionRead, Resource{}, Deny, CodeForbidden},

		{"supervisor of A is staff in B: objective write in B", supAStaffB, ActionObjectiveWrite, inB, Deny, CodeForbidden},
		{"supervisor of A is staff in B: objective write in A", supAStaffB, ActionObjectiveWrite, inA, Allow, ""},
		{"supervisor of A is staff in B: dashboard B", supAStaffB, ActionDashboardDivision, inB, Deny, CodeForbidden},
		{"supervisor of A is staff in B: removes staff in B", supAStaffB, ActionDivisionMemberManage, inB, Deny, CodeForbidden},
		{"admin member creates project", adminStaffA, ActionProjectCreate, inA, Allow, ""},
		{"admin member cannot create project elsewhere", adminStaffA, ActionProjectCreate, inB, Deny, CodeForbidden},

		{"assignee outside division is hidden", staffNone, ActionTaskRead, Resource{DivisionID: divB, IsAssignee: true}, Hide, ""},
		{"reviewer outside division is hidden", staffNone, ActionReviewRead, Resource{DivisionID: divB, IsReviewer: true}, Hide, ""},
		{"PIC outside division is hidden", staffNone, ActionKpiUpdateActual, Resource{DivisionID: divB, IsPIC: true}, Hide, ""},
		{"assignee timer outside division is hidden", staffNone, ActionTimeStart, Resource{DivisionID: divB, IsAssignee: true}, Hide, ""},

		{"PIC updates actual", staffA, ActionKpiUpdateActual, Resource{DivisionID: divA, IsPIC: true}, Allow, ""},
		{"non-PIC staff updates actual", staffA, ActionKpiUpdateActual, inA, Deny, CodeForbidden},
		{"supervisor writes past-year objective", supA, ActionObjectiveWrite, Resource{DivisionID: divA, PastYear: true}, Deny, CodeObjectiveYearClosed},
		{"manager writes past-year kpi", manager, ActionKpiWrite, Resource{DivisionID: divA, PastYear: true}, Deny, CodeObjectiveYearClosed},
		{"admin writes past-year objective", admin, ActionObjectiveWrite, Resource{DivisionID: divA, PastYear: true}, Allow, ""},
		{"staff past-year objective stays plain 403", staffA, ActionObjectiveWrite, Resource{DivisionID: divA, PastYear: true}, Deny, CodeForbidden},

		{"staff updates others' task", staffA, ActionTaskUpdate, inA, Allow, ""},
		{"staff links others' task to a past-year KPI", staffA, ActionTaskLinkKpi, Resource{DivisionID: divA, PastYear: true}, Deny, CodeObjectiveYearClosed},
		{"creator deletes a task under a past-year KPI", staffA, ActionTaskDelete, Resource{DivisionID: divA, IsCreator: true, PastYear: true}, Deny, CodeObjectiveYearClosed},
		{"member cannot delete a task under a past-year KPI", staffA, ActionTaskDelete, Resource{DivisionID: divA, PastYear: true}, Deny, CodeForbidden},
		{"admin deletes a task under a past-year KPI", admin, ActionTaskDelete, Resource{DivisionID: divA, PastYear: true}, Allow, ""},
		{"admin links a task to a past-year KPI", admin, ActionTaskLinkKpi, Resource{DivisionID: divA, PastYear: true}, Allow, ""},
		{"assignee sets reviewers", staffA, ActionTaskSetReviewers, Resource{DivisionID: divA, IsAssignee: true}, Allow, ""},
		{"assignee and creator turns off review", staffA, ActionTaskTurnOffReview, Resource{DivisionID: divA, IsAssignee: true, IsCreator: true}, Deny, CodeForbidden},
		{"team member reopens a closed task", staffA, ActionTaskMove, Resource{DivisionID: divA, IsTeamMember: true, TaskClosed: true}, Allow, ""},
		{"assignee updates task", staffA, ActionTaskUpdate, Resource{DivisionID: divA, IsAssignee: true}, Allow, ""},
		{"team member submits", staffA, ActionTaskSubmit, Resource{DivisionID: divA, IsTeamMember: true}, Allow, ""},
		{"staff submits others' task", staffA, ActionTaskSubmit, inA, Allow, ""},

		{"self review", supA, ActionReviewDecide, Resource{DivisionID: divA, IsAssignee: true, IsReviewer: true}, Deny, CodeSelfReviewForbidden},
		{"not a reviewer", supA, ActionReviewDecide, inA, Deny, CodeNotAReviewer},
		{"submitter decides own submission", manager, ActionReviewDecide, Resource{DivisionID: divB, IsSubmitter: true, IsReviewer: true}, Deny, CodeSelfReviewForbidden},
		{"supervisor starts timer on others' task", supA, ActionTimeStart, inA, Deny, CodeTimerNotAssignee},

		{"shared reader reads knowledge", staffA, ActionKnowledgeRead, Resource{DivisionID: divB, IsShared: true}, Allow, ""},
		{"creator outside division no longer reads published knowledge", staffNone, ActionKnowledgeRead, Resource{DivisionID: divB, IsCreator: true}, Hide, ""},
		{"creator outside division no longer edits published knowledge", staffNone, ActionKnowledgeWrite, Resource{DivisionID: divB, IsCreator: true}, Hide, ""},
		{"creator outside division reads own draft", staffNone, ActionKnowledgeRead, Resource{DivisionID: divB, IsCreator: true, PrivateDraft: true}, Allow, ""},
		{"unshared knowledge hidden", staffA, ActionKnowledgeRead, inB, Hide, ""},
		{"private draft hidden from admin", admin, ActionKnowledgeRead, Resource{DivisionID: divA, PrivateDraft: true}, Hide, ""},
		{"shared reader cannot write", staffA, ActionKnowledgeWrite, Resource{DivisionID: divB, IsShared: true}, Deny, CodeForbidden},
		{"division member comments on knowledge", staffA, ActionKnowledgeComment, inA, Allow, ""},
		{"shared reader comments on knowledge", staffA, ActionKnowledgeComment, Resource{DivisionID: divB, IsShared: true}, Allow, ""},
		{"unshared knowledge takes no comment", staffA, ActionKnowledgeComment, inB, Hide, ""},
		{"private draft takes no comment", admin, ActionKnowledgeComment, Resource{DivisionID: divA, PrivateDraft: true}, Hide, ""},
		{"author comments on own draft", staffA, ActionKnowledgeComment, Resource{DivisionID: divA, IsCreator: true, PrivateDraft: true}, Allow, ""},
		{"author writes knowledge", staffA, ActionKnowledgeWrite, Resource{DivisionID: divA, IsCreator: true}, Allow, ""},
		{"member edits others' knowledge", staffA, ActionKnowledgeWrite, inA, Deny, CodeForbidden},

		{"unknown action", admin, Action("nope"), inA, Deny, CodeForbidden},
		{"invalid tenant role", p(TenantRole("root")), ActionMeRead, Resource{}, Deny, CodeForbidden},
		{"zero principal", Principal{}, ActionMeRead, Resource{}, Deny, CodeForbidden},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			got := Decide(tc.p, tc.a, tc.r)
			if got.Effect != tc.want || (tc.want == Deny && got.Code != tc.code) {
				t.Fatalf("Decide(%s, %s) = %+v, want effect %d code %q", tc.p.TenantRole, tc.a, got, tc.want, tc.code)
			}
		})
	}
}

func TestDivisionScope(t *testing.T) {
	t.Parallel()
	tenant, self, divA, divB := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	staffA := Principal{TenantID: tenant, UserID: self, Memberships: []Membership{{divA, DivisionRoleStaff}}}
	manager := Principal{TenantID: tenant, UserID: self, TenantRole: TenantRoleManager}
	t.Run("member same division is idempotent", func(t *testing.T) {
		t.Parallel()
		c := &Check{}
		ctx := WithCheck(WithPrincipal(t.Context(), staffA), c)
		got, err := DivisionScope(ctx, divA)
		if err != nil || got != (ScopeResult{DivisionID: divA, Role: DivisionRoleStaff}) {
			t.Fatalf("scope = %+v, %v", got, err)
		}
		if _, err := DivisionScope(ctx, divA); err != nil {
			t.Fatalf("second call same division: %v", err)
		}
		if s, ok := ScopeFrom(ctx); !ok || s.DivisionID != divA || !c.Scoped() {
			t.Fatalf("ScopeFrom = %+v, %v", s, ok)
		}
	})
	t.Run("other division is 404 and installs nothing", func(t *testing.T) {
		t.Parallel()
		c := &Check{}
		ctx := WithCheck(WithPrincipal(t.Context(), staffA), c)
		if _, err := DivisionScope(ctx, divB); !errors.Is(err, apperr.ErrNotFound) {
			t.Fatalf("err = %v, want not found", err)
		}
		if _, ok := ScopeFrom(ctx); ok || c.Scoped() {
			t.Fatal("scope installed for an unreadable division")
		}
	})
	t.Run("second different division is 404", func(t *testing.T) {
		t.Parallel()
		ctx := WithCheck(WithPrincipal(t.Context(), manager), &Check{})
		got, err := DivisionScope(ctx, divA)
		if err != nil || got != (ScopeResult{DivisionID: divA, TenantRole: TenantRoleManager}) {
			t.Fatalf("scope = %+v, %v", got, err)
		}
		if _, err := DivisionScope(ctx, divB); !errors.Is(err, apperr.ErrNotFound) {
			t.Fatalf("err = %v, want not found", err)
		}
		if s, _ := ScopeFrom(ctx); s.DivisionID != divA {
			t.Fatalf("scope changed to %v", s.DivisionID)
		}
	})
	t.Run("nil division is 404", func(t *testing.T) {
		t.Parallel()
		ctx := WithCheck(WithPrincipal(t.Context(), manager), &Check{})
		if _, err := DivisionScope(ctx, uuid.Nil()); !errors.Is(err, apperr.ErrNotFound) {
			t.Fatalf("err = %v", err)
		}
	})
	t.Run("no principal", func(t *testing.T) {
		t.Parallel()
		if _, err := DivisionScope(t.Context(), divA); !errors.Is(err, apperr.ErrUnauthenticated) {
			t.Fatalf("err = %v", err)
		}
	})
	t.Run("require scopes division actions", func(t *testing.T) {
		t.Parallel()
		c := &Check{}
		ctx := WithCheck(WithPrincipal(t.Context(), manager), c)
		if err := Require(ctx, ActionTaskRead, Resource{DivisionID: divA}); err != nil {
			t.Fatal(err)
		}
		if s, ok := ScopeFrom(ctx); !ok || s.DivisionID != divA || !c.Done() {
			t.Fatalf("scope = %+v, %v", s, ok)
		}
		if err := Require(ctx, ActionObjectiveWrite, Resource{DivisionID: divB}); !errors.Is(err, apperr.ErrNotFound) {
			t.Fatalf("second division err = %v, want not found", err)
		}
	})
	t.Run("require on unreadable division is 404 before forbidden", func(t *testing.T) {
		t.Parallel()
		ctx := WithCheck(WithPrincipal(t.Context(), staffA), &Check{})
		if err := Require(ctx, ActionDivisionRename, Resource{DivisionID: divB}); !errors.Is(err, apperr.ErrNotFound) {
			t.Fatalf("err = %v, want not found", err)
		}
	})
	t.Run("knowledge read keeps share rules and does not scope", func(t *testing.T) {
		t.Parallel()
		ctx := WithCheck(WithPrincipal(t.Context(), staffA), &Check{})
		if err := Require(ctx, ActionKnowledgeRead, Resource{DivisionID: divB, IsShared: true}); err != nil {
			t.Fatal(err)
		}
		if _, ok := ScopeFrom(ctx); ok {
			t.Fatal("knowledge read installed a scope")
		}
		if err := Require(ctx, ActionTaskRead, Resource{DivisionID: divA}); err != nil {
			t.Fatal(err)
		}
	})
	t.Run("tenant actions do not scope", func(t *testing.T) {
		t.Parallel()
		ctx := WithCheck(WithPrincipal(t.Context(), manager), &Check{})
		if err := Require(ctx, ActionTimeSelf, Resource{}); err != nil {
			t.Fatal(err)
		}
		if _, ok := ScopeFrom(ctx); ok {
			t.Fatal("tenant action installed a scope")
		}
	})
}

func TestEveryPolicyHasAScope(t *testing.T) {
	t.Parallel()
	for id, p := range Policies {
		switch p.Scope {
		case ScopeDivision, ScopeTenant, ScopeCrossDivision:
		default:
			t.Errorf("%s: no scope", id)
		}
		if p.Resource == ResDivisionQuery && p.Scope != ScopeDivision {
			t.Errorf("%s: ResDivisionQuery on a non-division operation", id)
		}
		if p.Scope == ScopeDivision && p.Resource != ResDivisionPath && p.Resource != ResDivisionQuery && p.Resource != ResHandler {
			t.Errorf("%s: division operation resolves no division", id)
		}
		if p.Scope == ScopeDivision && p.Resource == ResHandler && !autoScoped(p.Action) {
			t.Errorf("%s: Require(%s) would not install the division scope", id, p.Action)
		}
		if p.Scope == ScopeDivision && p.Auth != AuthRequired {
			t.Errorf("%s: division operation must require a session", id)
		}
	}
	for _, id := range []string{"getMe", "updateMe", "listSharedKnowledge", "getKnowledge", "listShareTargets",
		"getDashboardOverview", "search"} {
		if Policies[id].Scope != ScopeCrossDivision {
			t.Errorf("%s: scope %d, want cross-division", id, Policies[id].Scope)
		}
	}
	for _, id := range []string{"putDivisionMember", "deleteDivisionMember", "listDivisions", "updateDivision", "setTeamMembers", "stopTimer",
		"markMyNotificationsRead"} {
		if Policies[id].Scope != ScopeTenant {
			t.Errorf("%s: scope %d, want tenant", id, Policies[id].Scope)
		}
	}
	for _, id := range []string{"listTasks", "listProjects", "listObjectives", "listKpis", "listKnowledge", "listRecurringSeries",
		"listMyReviews", "listDivisionMembers", "getDashboardDivision", "getDashboardWorkload", "startTimer",
		"listMyNotifications", "getMyUnreadNotificationCount",
		"markMyNotificationsUnread", "archiveMyNotifications", "unarchiveMyNotifications", "bulkMyNotifications",
		"listMyPins", "createMyPin", "moveMyPin", "deleteMyPin"} {
		if Policies[id].Scope != ScopeDivision {
			t.Errorf("%s: scope %d, want division", id, Policies[id].Scope)
		}
	}
	if _, ok := Policies["setDivisionSupervisors"]; ok {
		t.Error("setDivisionSupervisors must be removed")
	}
}

func TestPoliciesUseKnownActions(t *testing.T) {
	t.Parallel()
	admin := Principal{TenantID: uuid.NewV7(), UserID: uuid.NewV7(), TenantRole: TenantRoleAdmin, PlatformAdmin: true}
	for id, p := range Policies {
		res := Resource{DivisionID: uuid.NewV7(), UserID: admin.UserID, IsReviewer: true}
		if onlyAssigneeTracksTime := p.Action == ActionTimeStart; onlyAssigneeTracksTime {
			res.IsAssignee = true
		}
		who := admin
		if nonMemberAdminsDoNotCreateProjects := p.Action == ActionProjectCreate; nonMemberAdminsDoNotCreateProjects {
			who.TenantRole = TenantRoleManager
		}
		switch p.Action {
		case ActionPersonalScoreSet:
			res.UserID = uuid.NewV7()
		case ActionPersonalScoreCheck:
			res.UserID = uuid.NewV7()
			who.Memberships = []Membership{{res.DivisionID, DivisionRoleSupervisor}}
		}
		if d := Decide(who, p.Action, res); !d.Allowed() {
			t.Errorf("%s: admin is denied %s (%+v); unknown action?", id, p.Action, d)
		}
	}
}

func TestDivisionSetTaskPrefix(t *testing.T) {
	t.Parallel()
	tenant, self, divA := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	for _, c := range []struct {
		name  string
		p     Principal
		allow bool
	}{
		{"admin", Principal{TenantID: tenant, UserID: self, TenantRole: TenantRoleAdmin}, true},
		{"admin supervisor", Principal{TenantID: tenant, UserID: self, TenantRole: TenantRoleAdmin, Memberships: []Membership{{divA, DivisionRoleSupervisor}}}, true},
		{"manager", Principal{TenantID: tenant, UserID: self, TenantRole: TenantRoleManager}, false},
		{"supervisor", Principal{TenantID: tenant, UserID: self, Memberships: []Membership{{divA, DivisionRoleSupervisor}}}, false},
		{"staff", Principal{TenantID: tenant, UserID: self, Memberships: []Membership{{divA, DivisionRoleStaff}}}, false},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			ctx := WithCheck(WithPrincipal(t.Context(), c.p), &Check{})
			err := Require(ctx, ActionDivisionSetTaskPrefix, Resource{DivisionID: divA})
			switch {
			case c.allow && err != nil:
				t.Fatalf("err = %v, want allowed", err)
			case !c.allow && !errors.Is(err, apperr.ErrForbidden):
				t.Fatalf("err = %v, want forbidden", err)
			}
			if got := DivisionFlags(c.p, divA).CanChangeTaskPrefix; got != c.allow {
				t.Errorf("CanChangeTaskPrefix = %v, want %v", got, c.allow)
			}
		})
	}
	outsider := Principal{TenantID: tenant, UserID: self, Memberships: []Membership{{uuid.NewV7(), DivisionRoleSupervisor}}}
	ctx := WithCheck(WithPrincipal(t.Context(), outsider), &Check{})
	if err := Require(ctx, ActionDivisionSetTaskPrefix, Resource{DivisionID: divA}); !errors.Is(err, apperr.ErrNotFound) {
		t.Fatalf("other division err = %v, want not found", err)
	}
}

func TestGetTaskByKeyPolicy(t *testing.T) {
	t.Parallel()
	p, ok := Policies["getTaskByKey"]
	if !ok {
		t.Fatal("getTaskByKey has no policy")
	}
	want := Policy{Pattern: "GET /tasks/by-key", Action: ActionTaskRead, Resource: ResDivisionQuery, Scope: ScopeDivision}
	if p != want {
		t.Errorf("getTaskByKey = %+v, want %+v", p, want)
	}
}

func TestDivisionFlags(t *testing.T) {
	t.Parallel()
	tenant, self, divA := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	for _, c := range []struct {
		name                string
		p                   Principal
		members, supervisor bool
	}{
		{"admin", Principal{TenantID: tenant, UserID: self, TenantRole: TenantRoleAdmin}, true, true},
		{"manager", Principal{TenantID: tenant, UserID: self, TenantRole: TenantRoleManager}, false, false},
		{"supervisor", Principal{TenantID: tenant, UserID: self, Memberships: []Membership{{divA, DivisionRoleSupervisor}}}, true, false},
		{"staff", Principal{TenantID: tenant, UserID: self, Memberships: []Membership{{divA, DivisionRoleStaff}}}, false, false},
	} {
		f := DivisionFlags(c.p, divA)
		if f.CanManageMembers != c.members || f.CanManageSupervisors != c.supervisor {
			t.Errorf("%s: members=%v supervisors=%v, want %v %v", c.name, f.CanManageMembers, f.CanManageSupervisors, c.members, c.supervisor)
		}
	}
	g := Global(Principal{TenantID: tenant, UserID: self, Memberships: []Membership{{divA, DivisionRoleSupervisor}}})
	if !g.ReviewTasks || !g.CreateProjects || !g.ManageObjectives || !g.ViewDashboard {
		t.Errorf("supervisor global = %+v", g)
	}
	g = Global(Principal{TenantID: tenant, UserID: self})
	if g.ReviewTasks || g.CreateProjects || g.CreateTasks || g.ViewAllDivisions {
		t.Errorf("no-division global = %+v", g)
	}
	g = Global(Principal{TenantID: tenant, UserID: self, TenantRole: TenantRoleAdmin, Memberships: []Membership{{divA, DivisionRoleStaff}}})
	if !g.CreateProjects || !g.ViewDashboard {
		t.Errorf("admin member global = %+v", g)
	}
	if Global(Principal{TenantID: tenant, UserID: self, TenantRole: TenantRoleAdmin}).CreateProjects {
		t.Error("admin without membership must not create projects")
	}
}

func TestDecideArchivedDivisionConflictsOnlyAfterNotFoundAndForbidden(t *testing.T) {
	t.Parallel()
	tenant, divA, divB, self := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	archived := []uuid.UUID{divA}
	admin := Principal{TenantID: tenant, UserID: self, TenantRole: TenantRoleAdmin, ArchivedDivisionIDs: archived}
	staffA := Principal{TenantID: tenant, UserID: self, Memberships: []Membership{{divA, DivisionRoleStaff}}, ArchivedDivisionIDs: archived}
	supA := Principal{TenantID: tenant, UserID: self, Memberships: []Membership{{divA, DivisionRoleSupervisor}}, ArchivedDivisionIDs: archived}
	staffB := Principal{TenantID: tenant, UserID: self, Memberships: []Membership{{divB, DivisionRoleStaff}}, ArchivedDivisionIDs: archived}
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
		{"admin task prefix archived", admin, ActionDivisionSetTaskPrefix, inA, Conflict, CodeDivisionArchived},
		{"supervisor task prefix stays 403", supA, ActionDivisionSetTaskPrefix, inA, Deny, CodeForbidden},
		{"admin objective write", admin, ActionObjectiveWrite, inA, Conflict, CodeDivisionArchived},
		{"admin manages members", admin, ActionDivisionMemberManage, inA, Conflict, CodeDivisionArchived},
		{"supervisor manages staff", supA, ActionDivisionMemberManage, inA, Conflict, CodeDivisionArchived},
		{"member task create", staffA, ActionTaskCreate, inA, Conflict, CodeDivisionArchived},
		{"PIC check-in", staffA, ActionKpiUpdateActual, Resource{DivisionID: divA, IsPIC: true}, Conflict, CodeDivisionArchived},
		{"assignee timer start", staffA, ActionTimeStart, Resource{DivisionID: divA, IsAssignee: true}, Conflict, CodeDivisionArchived},
		{"member knowledge create", staffA, ActionKnowledgeCreate, inA, Conflict, CodeDivisionArchived},
		{"member not entitled stays 403", staffA, ActionObjectiveWrite, inA, Deny, CodeForbidden},
		{"staff manages members stays 403", staffA, ActionDivisionMemberManage, inA, Deny, CodeForbidden},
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
	if f := DivisionFlags(admin, divA); !f.CanArchive || f.CanEdit || !f.CanViewDashboard || f.CanManageMembers {
		t.Errorf("admin flags of an archived division = %+v", f)
	}
	if p := admin.WithDivisionArchived(divA, false); p.DivisionArchived(divA) || !admin.DivisionArchived(divA) {
		t.Error("WithDivisionArchived must return a modified copy")
	}

	active := Principal{TenantID: tenant, UserID: self, TenantRole: TenantRoleAdmin}
	ctx := WithCheck(WithPrincipal(t.Context(), active), &Check{})
	_ = Require(ctx, ActionTaskRead, Resource{DivisionID: divA})
	_ = Require(ctx, ActionDivisionArchive, Resource{DivisionID: divA})
	if got := WrittenDivisions(ctx); len(got) != 0 {
		t.Fatalf("reads/archive recorded %v", got)
	}
	ctx = WithCheck(WithPrincipal(t.Context(), active), &Check{})
	_ = Require(ctx, ActionObjectiveWrite, Resource{DivisionID: divB})
	_ = Require(ctx, ActionTaskCreate, Resource{DivisionID: divB})
	if got := WrittenDivisions(ctx); len(got) != 1 || got[0] != divB {
		t.Fatalf("recorded %v, want [divB]", got)
	}
}

func TestPersonalScoreRules(t *testing.T) {
	t.Parallel()
	tenant, self, other, divA := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	supervisor := []Membership{{divA, DivisionRoleSupervisor}}
	const own = CodeOwnScoreForbidden
	for _, c := range []struct {
		name                       string
		p                          Principal
		read, set                  bool
		check                      bool
		setOwnCode, checkOwnCode   string
		readWhenSupervisingOnesDiv bool
	}{
		{name: "admin", p: Principal{TenantRole: TenantRoleAdmin}, read: true, set: true, setOwnCode: own, readWhenSupervisingOnesDiv: true},
		{name: "manager", p: Principal{TenantRole: TenantRoleManager}, read: true, set: true, setOwnCode: own, readWhenSupervisingOnesDiv: true},
		{name: "supervisor", p: Principal{Memberships: supervisor}, check: true, checkOwnCode: own, readWhenSupervisingOnesDiv: true},
		{name: "admin supervising", p: Principal{TenantRole: TenantRoleAdmin, Memberships: supervisor}, read: true, set: true, check: true, setOwnCode: own, checkOwnCode: own, readWhenSupervisingOnesDiv: true},
		{name: "staff", p: Principal{Memberships: []Membership{{divA, DivisionRoleStaff}}}},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			c.p.TenantID, c.p.UserID = tenant, self
			expect := func(what string, a Action, r Resource, want bool, code string) {
				t.Helper()
				if d := Decide(c.p, a, r); d.Allowed() != want || (code != "" && d.Code != code) {
					t.Errorf("%s = %+v, want allowed %v code %q", what, d, want, code)
				}
			}
			expect("read own", ActionPersonalScoreRead, Resource{UserID: self}, true, "")
			expect("read other", ActionPersonalScoreRead, Resource{UserID: other}, c.read, "")
			if c.readWhenSupervisingOnesDiv {
				expect("read supervised", ActionPersonalScoreRead, Resource{UserID: other, SupervisedPerson: true}, true, "")
			}
			expect("set or unlock other", ActionPersonalScoreSet, Resource{UserID: other}, c.set, "")
			expect("set or unlock own", ActionPersonalScoreSet, Resource{UserID: self}, false, c.setOwnCode)
			expect("set own as the only setter", ActionPersonalScoreSet, Resource{UserID: self, OnlyScoreSetter: true}, c.set, "")
			expect("check own as the only setter", ActionPersonalScoreCheck, Resource{UserID: self, DivisionID: divA, OnlyScoreSetter: true}, false, c.checkOwnCode)
			expect("set nobody", ActionPersonalScoreSet, Resource{}, false, "")
			expect("check other", ActionPersonalScoreCheck, Resource{UserID: other, DivisionID: divA}, c.check, "")
			expect("check own", ActionPersonalScoreCheck, Resource{UserID: self, DivisionID: divA}, false, c.checkOwnCode)
			expect("check in other division", ActionPersonalScoreCheck, Resource{UserID: other, DivisionID: uuid.NewV7()}, false, "")
		})
	}
}
