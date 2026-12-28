import type { ListPeopleParams } from "@/api/generated/model/listPeopleParams";
import type { UserSummary } from "@/api/generated/model/userSummary";

export function reviewerCandidates(divisionId: string) {
  return { division_id: divisionId, purpose: "reviewer" } satisfies ListPeopleParams;
}

export function reviewersOfAnyDivision(reviewers: readonly UserSummary[]): UserSummary[] {
  return reviewers.filter((p) => p.tenant_role === "admin" || p.tenant_role === "manager");
}
