import type { Me } from "@/api/generated/model/me";

export function canOpenWorkload(me: Pick<Me, "permissions" | "memberships">): boolean {
  return me.permissions.view_dashboard || me.memberships.some((m) => m.role === "supervisor");
}

export function pickWorkloadDivision({
  options,
  remembered,
  own,
  memberCounts,
}: {
  options: readonly { id: string }[];
  remembered: string | null;
  own: readonly (string | null | undefined)[];
  memberCounts: ReadonlyMap<string, number> | undefined;
}): string | undefined {
  const available = new Set(options.map((d) => d.id));
  const members = (id: string) => memberCounts?.get(id) ?? 0;
  const ownWithPeople = own.filter(
    (id): id is string => typeof id === "string" && (!memberCounts || members(id) > 0),
  );
  const largest = memberCounts
    ? options.reduce<string | undefined>(
        (best, d) => (members(d.id) > (best ? members(best) : 0) ? d.id : best),
        undefined,
      )
    : undefined;
  return [remembered, ...ownWithPeople, largest, options[0]?.id].find(
    (id): id is string => typeof id === "string" && available.has(id),
  );
}
