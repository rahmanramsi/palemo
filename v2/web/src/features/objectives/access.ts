// Display-only hints for the division objectives page. The API authorizes every request
// (403 `forbidden` / `objective_year_closed`). Sources (fail closed: only `=== true` shows a
// control): `Division.permissions` (create objective, statement), `Objective.permissions` on list
// items (edit/delete; already year-aware), `ObjectiveDetail.permissions` and `Kpi.permissions` on
// the detail screens. `can_create_objective` does not know the year: "Add objective" is offered
// only for the current and future years (an admin's past-year create is not offered in the UI).
import type { Division } from "@/api/generated/model/division";
import { useSession } from "@/app/session";
import { currentYear } from "@/features/objectives/year";

export type ObjectiveAccess = {
  userId: string | undefined;
  /**
   * "Add objective" for `division` in `year`. Undefined while the division (and so its flags) is
   * not loaded: no controls and no "view only" note; both appear with the division header.
   */
  canCreate: (division: Division | undefined, year: number) => boolean | undefined;
  /** Division-level objective management (row actions column); rows still use their own flags. */
  canManage: (division: Division | undefined) => boolean | undefined;
  /** Edit the division statement (vision/mission): `Division.permissions.can_edit`. */
  canEditStatement: (division: Division | undefined) => boolean;
  /** Divisions this user works with on the "My division" page (null = all readable divisions). */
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
        : [...new Set([...me.supervised_division_ids, ...me.member_division_ids])],
  };
}
