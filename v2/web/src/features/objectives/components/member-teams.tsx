import { useLingui } from "@lingui/react/macro";

import type { DivisionMember } from "@/api/generated/model/divisionMember";
import { NameList } from "@/shared/display/name-list";

export function MemberTeams({ member }: { member: DivisionMember }) {
  const { t } = useLingui();
  if (member.teams.length === 0) return <span className="sr-only">{t`None`}</span>;
  return (
    <span className="[overflow-wrap:anywhere]">
      <NameList names={member.teams.map((team) => team.name)} />
    </span>
  );
}
