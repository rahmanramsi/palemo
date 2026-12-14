// Display-only permission helpers (PLAN §3). They decide what to SHOW; the API decides what is
// ALLOWED. Every screen still handles 403 (forbidden) and 404 (not found / other tenant), and a
// hidden button is never a security control. Sources:
// - `/me.permissions` (MePermissions flags) and `/me.user.role`, read once by the session;
// - per-resource hints in responses (`permissions` on Project, Task, Objective, Kpi, Knowledge,
//   Review). Do not decide on role names: when a flag is missing, show less (fail closed).
import type { MePermissions } from "@/api/generated/model/mePermissions";
import { useSession } from "@/app/session";

/** `/me.permissions`, or null while the session is loading/unavailable. */
export function usePermissions(): MePermissions | null {
  return useSession().me?.permissions ?? null;
}

/** Resource-level hint (`can_edit` on the resource). Missing → false. */
export function canEdit(resource: { can_edit?: boolean } | null | undefined): boolean {
  return resource?.can_edit === true;
}
