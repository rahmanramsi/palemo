package idempotency

import (
	"encoding/json/v2"
	"uuid"

	"github.com/palemo/palemo/api/internal/authz"
)

const storedRights = "actor_rights"

type rights struct {
	TenantRole    authz.TenantRole                 `json:"tenant_role"`
	PlatformAdmin bool                             `json:"platform_admin"`
	Divisions     map[uuid.UUID]authz.DivisionRole `json:"divisions"`
}

func rightsOf(p authz.Principal) (string, error) {
	held := rights{TenantRole: p.TenantRole, PlatformAdmin: p.PlatformAdmin, Divisions: map[uuid.UUID]authz.DivisionRole{}}
	for _, m := range p.Memberships {
		held.Divisions[m.DivisionID] = m.Role
	}
	b, err := json.Marshal(held, json.Deterministic(true))
	return string(b), err
}

func stillHolds(p authz.Principal, stored string) (bool, error) {
	if stored == "" {
		return true, nil
	}
	var before rights
	if err := json.Unmarshal([]byte(stored), &before); err != nil {
		return false, err
	}
	if before.PlatformAdmin && !p.PlatformAdmin {
		return false, nil
	}
	if p.IsAdmin() {
		return true, nil
	}
	if before.TenantRole == authz.TenantRoleAdmin || (before.TenantRole == authz.TenantRoleManager && !p.IsManager()) {
		return false, nil
	}
	for division, role := range before.Divisions {
		now, member := p.RoleIn(division)
		if !member || (role == authz.DivisionRoleSupervisor && now != authz.DivisionRoleSupervisor) {
			return false, nil
		}
	}
	return true, nil
}
