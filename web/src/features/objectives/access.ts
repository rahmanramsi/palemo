import type { Division } from "@/api/generated/model/division";
import { useSession } from "@/app/session";
import { currentYear } from "@/features/objectives/year";

export type ObjectiveAccess = {
  userId: string | undefined;
  canCreate: (division: Division | undefined, year: number) => boolean | undefined;
  canManage: (division: Division | undefined) => boolean | undefined;
  canEditStatement: (division: Division | undefined) => boolean;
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
    ownDivisionIds: !me
      ? null
      : me.permissions.view_all_divisions
        ? null
        : me.memberships.map((m) => m.division_id),
  };
}

export function setsUpDivision(division: Division): boolean {
  return (
    division.permissions.can_manage_supervisors === true ||
    division.permissions.can_archive === true
  );
}
