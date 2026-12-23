import { describe, expect, test } from "bun:test";

import { pickWorkloadDivision } from "../src/features/dashboard/workload-division";

const options = [{ id: "bd" }, { id: "ops" }, { id: "fin" }];
const counts = new Map([
  ["bd", 0],
  ["ops", 7],
  ["fin", 3],
]);

describe("pickWorkloadDivision", () => {
  test("skips an own division without members", () => {
    expect(
      pickWorkloadDivision({ options, remembered: null, own: ["bd", "fin"], memberCounts: counts }),
    ).toBe("fin");
  });

  test("falls back to the division with most members", () => {
    expect(
      pickWorkloadDivision({ options, remembered: null, own: ["bd"], memberCounts: counts }),
    ).toBe("ops");
  });

  test("keeps the division the user chose before", () => {
    expect(
      pickWorkloadDivision({ options, remembered: "bd", own: ["fin"], memberCounts: counts }),
    ).toBe("bd");
  });

  test("ignores divisions the user cannot view", () => {
    expect(
      pickWorkloadDivision({
        options: [{ id: "fin" }],
        remembered: "ops",
        own: ["ops"],
        memberCounts: counts,
      }),
    ).toBe("fin");
  });

  test("uses own division order while counts are unknown", () => {
    expect(
      pickWorkloadDivision({
        options,
        remembered: null,
        own: [null, "bd"],
        memberCounts: undefined,
      }),
    ).toBe("bd");
  });
});
