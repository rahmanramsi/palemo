import { useSession } from "@/app/session";

/**
 * Display only: hides admin-only controls (create division, teams, appearance) for users whose
 * `/me` says they cannot manage the organization. The API authorizes every request itself. In the
 * dev role preview (no `/me`) the controls are shown.
 */
export function useCanManageOrg(): boolean {
  const { me } = useSession();
  return me ? me.permissions.manage_organization : true;
}

/** Display only: organization settings (`PATCH /tenant`: time zone, color theme) — `manage_tenant`. */
export function useCanManageTenant(): boolean {
  const { me } = useSession();
  return me ? me.permissions.manage_tenant : true;
}
