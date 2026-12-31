import type { Division } from "@/api/generated/model/division";
import { useSession } from "@/app/session";
import { currentYear } from "@/features/objectives/year";

type DivisionRights = Pick<Division, "permissions">;

export type ObjectiveAccess = {
  userId: string | undefined;
  canCreate: (division: DivisionRights | undefined, year: number) => boolean | undefined;
  canManage: (division: DivisionRights | undefined) => boolean | undefined;
  canEditStatement: (division: DivisionRights | undefined) => boolean;
  leads: (divisionId: string | null) => boolean;
  leadsAny: boolean;
  ownDivisionIds: readonly string[] | null;
};

export function useObjectiveAccess(): ObjectiveAccess {
  const { me } = useSession();
  const thisYear = currentYear();

  return {
    userId: me?.user.id,
    canCreate: (division, year) =>
      division ? division.permissions.can_create_objective === true && year >= thisYear : undefined,
    canManage: (division) =>
      division ? division.permissions.can_create_objective === true : undefined,
    canEditStatement: (division) => division?.permissions.can_edit === true,
    leads: (divisionId) =>
      divisionId !== null &&
      me != null &&
      (me.tenant_role !== null ||
        me.memberships.some((m) => m.division_id === divisionId && m.role === "supervisor")),
    leadsAny:
      me != null &&
      (me.tenant_role !== null || me.memberships.some((m) => m.role === "supervisor")),
    ownDivisionIds: !me
      ? null
      : me.permissions.view_all_divisions
        ? null
        : me.memberships.map((m) => m.division_id),
  };
}
