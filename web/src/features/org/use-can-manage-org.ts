import { useSession } from "@/app/session";

export function useCanManageOrg(): boolean {
  const { me } = useSession();
  return me ? me.permissions.manage_organization : true;
}

export function useCanManageTenant(): boolean {
  const { me } = useSession();
  return me ? me.permissions.manage_tenant : true;
}

export function useCanViewAllDivisions(): boolean {
  const { me } = useSession();
  return me ? me.permissions.view_all_divisions : true;
}
