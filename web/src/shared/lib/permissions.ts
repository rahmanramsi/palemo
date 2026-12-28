import type { MePermissions } from "@/api/generated/model/mePermissions";
import { useSession } from "@/app/session";

export function usePermissions(): MePermissions | null {
  return useSession().me?.permissions ?? null;
}

export function canEdit(resource: { can_edit?: boolean } | null | undefined): boolean {
  return resource?.can_edit === true;
}
