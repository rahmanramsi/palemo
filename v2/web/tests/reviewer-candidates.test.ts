import { describe, expect, test } from "bun:test";

import { reviewerCandidates, reviewersOfAnyDivision } from "@/shared/pickers/reviewer-candidates";

describe("reviewer candidates", () => {
  test("ask the server for the reviewers of one division", () => {
    expect(reviewerCandidates("d1")).toEqual({ division_id: "d1", purpose: "reviewer" });
  });

  test("another division keeps only reviewers valid everywhere", () => {
    const people = [
      { id: "a", name: "Admin", tenant_role: "admin" as const },
      { id: "m", name: "Manager", tenant_role: "manager" as const },
      { id: "s", name: "Staff", tenant_role: null },
      { id: "u", name: "Unknown" },
    ];
    expect(reviewersOfAnyDivision(people).map((p) => p.id)).toEqual(["a", "m"]);
  });
});
