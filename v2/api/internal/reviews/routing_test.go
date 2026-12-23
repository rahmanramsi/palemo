package reviews

import (
	"context"
	"testing"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/authz"
)

func TestEligibilityUsesRoleInReviewDivision(t *testing.T) {
	a, b := uuid.NewV7(), uuid.NewV7()
	p := authz.Principal{UserID: uuid.NewV7(), Memberships: []authz.Membership{
		{DivisionID: a, Role: authz.DivisionRoleStaff}, {DivisionID: b, Role: authz.DivisionRoleSupervisor}}}
	if CurrentlyEligible(p, PoolSupervisors, a, false, nil, nil) {
		t.Error("supervisor of B must not decide the supervisors pool of A")
	}
	if !CurrentlyEligible(p, PoolSupervisors, b, false, nil, nil) {
		t.Error("supervisor of B decides the supervisors pool of B")
	}
	if CurrentlyEligible(p, PoolManagers, b, false, nil, nil) || CurrentlyEligible(p, PoolAdmins, b, false, nil, nil) {
		t.Error("a division supervisor is not in the managers or admins pool")
	}
	m := authz.Principal{UserID: uuid.NewV7(), TenantRole: authz.TenantRoleManager}
	if !CurrentlyEligible(m, PoolManagers, a, false, nil, nil) || CurrentlyEligible(m, PoolAdmins, a, false, nil, nil) {
		t.Error("manager decides the managers pool only")
	}
}

func TestQueueScopePerDivision(t *testing.T) {
	a, b := uuid.NewV7(), uuid.NewV7()
	p := authz.Principal{Memberships: []authz.Membership{
		{DivisionID: a, Role: authz.DivisionRoleStaff}, {DivisionID: b, Role: authz.DivisionRoleSupervisor}}}
	if sup, pool := queueScope(p, a); sup || pool != "" {
		t.Errorf("division A: %v %q", sup, pool)
	}
	if sup, pool := queueScope(p, b); !sup || pool != "" {
		t.Errorf("division B: %v %q", sup, pool)
	}
	p.TenantRole = authz.TenantRoleAdmin
	if sup, pool := queueScope(p, b); !sup || pool != string(PoolAdmins) {
		t.Errorf("admin supervising B: %v %q", sup, pool)
	}
	p.TenantRole = authz.TenantRoleManager
	if sup, pool := queueScope(p, a); sup || pool != string(PoolManagers) {
		t.Errorf("manager in A: %v %q", sup, pool)
	}
}

func TestPendingCountWithoutReadableActiveDivisionIsZero(t *testing.T) {
	p := authz.Principal{TenantID: uuid.NewV7(), UserID: uuid.NewV7()}
	if n, err := PendingCount(context.Background(), nil, p, nil); err != nil || n != 0 {
		t.Fatalf("nil division: %d %v", n, err)
	}
	other := uuid.NewV7()
	if n, err := PendingCount(context.Background(), nil, p, &other); err != nil || n != 0 {
		t.Fatalf("unreadable division: %d %v", n, err)
	}
}
