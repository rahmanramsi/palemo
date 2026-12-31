import { plural } from "@lingui/core/macro";

import type { UserSummary } from "@/api/generated/model/userSummary";
import { PersonInitials } from "@/shared/display/person-initials";
import { divisionNames, type DivisionLookup } from "@/shared/lookups/divisions";
import { OptionLabel } from "@/shared/pickers/option-label";

export function PersonOption({
  person,
  lookup,
  openTasks,
}: {
  person: UserSummary;
  lookup: DivisionLookup | undefined;
  openTasks?: number | undefined;
}) {
  const divisions = divisionNames(lookup, person.division_ids ?? []).join(", ");
  const tasks = openTasks ? plural(openTasks, { one: "# open task", other: "# open tasks" }) : "";
  return (
    <>
      <PersonInitials name={person.name} />
      <OptionLabel
        label={person.name}
        detail={[divisions, tasks].filter(Boolean).join(" · ") || undefined}
      />
    </>
  );
}
