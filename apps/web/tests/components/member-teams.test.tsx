import { describe, expect, test } from "bun:test";

import type { DivisionMember } from "../../src/api/generated/model/divisionMember";
import { MemberTeams } from "../../src/features/objectives/components/member-teams";
import { renderHtml } from "./render";

function member(teams: DivisionMember["teams"]): DivisionMember {
  return {
    user: { id: "u1", name: "Ana" },
    role: "staff",
    created_at: "2026-01-01T00:00:00Z",
    teams,
  } as DivisionMember;
}

describe("division member teams", () => {
  test("lists every team name in order", () => {
    const html = renderHtml(
      <MemberTeams
        member={member([
          { id: "t1", name: "Alpha" },
          { id: "t2", name: "Beta" },
        ])}
      />,
    );
    expect(html).toContain("<bdi>Alpha</bdi> and <bdi>Beta</bdi>");
  });

  test("a member without a team has the empty value for screen readers only", () => {
    const html = renderHtml(<MemberTeams member={member([])} />);
    expect(html).toBe('<span class="sr-only">None</span>');
  });
});
