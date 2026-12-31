import { useLingui } from "@lingui/react/macro";

import type { DivisionMember } from "@/api/generated/model/divisionMember";
import { NameList } from "@/shared/display/name-list";

export function MemberTeams({ member }: { member: DivisionMember }) {
  const { t } = useLingui();
  if (member.teams.length === 0) return <span className="sr-only">{t`None`}</span>;
  const names = member.teams.map((team) => team.name);
  return (
    <span title={names.join(", ")} className="line-clamp-2 [overflow-wrap:anywhere]">
      <NameList names={names} />
    </span>
  );
}
