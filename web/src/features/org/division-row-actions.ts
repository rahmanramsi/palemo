import type { Division } from "@/api/generated/model/division";

export type DivisionRowActions = { restore: boolean; rename: boolean; archive: boolean };

export function divisionRowActions(
  division: Pick<Division, "archived_at" | "permissions">,
): DivisionRowActions {
  const p = division.permissions;
  const canArchive = p.can_archive === true;
  if (division.archived_at !== null) return { restore: canArchive, rename: false, archive: false };
  return {
    restore: false,
    rename: p.can_edit === true && p.can_manage_supervisors === true,
    archive: canArchive,
  };
}

export function opensDivisionRecord(division: Pick<Division, "archived_at">): boolean {
  return division.archived_at !== null;
}
