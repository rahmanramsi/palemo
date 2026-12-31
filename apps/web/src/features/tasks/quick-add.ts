import type { TaskCreate } from "@/api/generated/model/taskCreate";
import { useSession } from "@/app/session";
import { divisionsWhere, useDivisionLookup } from "@/shared/lookups/divisions";

export type QuickAddBase = Pick<TaskCreate, "division_id" | "project_id" | "assignee_ids">;

export function useDivisionQuickAdd(divisionId: string | undefined): QuickAddBase | null {
  const { me } = useSession();
  const divisions = useDivisionLookup({ enabled: Boolean(divisionId) }).data;
  if (!divisions || !me || !divisionId) return null;
  const creatable = divisionsWhere(divisions.options, "can_create_task");
  if (!creatable.some((division) => division.id === divisionId)) return null;
  const member = me.memberships.some((membership) => membership.division_id === divisionId);
  return { division_id: divisionId, assignee_ids: member ? [me.user.id] : [] };
}
