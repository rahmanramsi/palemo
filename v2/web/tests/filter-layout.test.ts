import { describe, expect, test } from "bun:test";

import { inlineFilterCount } from "../src/shared/data-table/filter-layout";

describe("inlineFilterCount", () => {
  test("keeps every field inline when there are at most three", () => {
    expect(inlineFilterCount({ fields: 2, hasSearch: true })).toBe(2);
    expect(inlineFilterCount({ fields: 3, hasSearch: false })).toBe(3);
    expect(inlineFilterCount({ fields: 1, hasSearch: true })).toBe(1);
  });

  test("folds fields after search and two filters", () => {
    expect(inlineFilterCount({ fields: 3, hasSearch: true })).toBe(2);
    expect(inlineFilterCount({ fields: 4, hasSearch: true })).toBe(2);
  });

  test("folds fields after three filters without search", () => {
    expect(inlineFilterCount({ fields: 5, hasSearch: false })).toBe(3);
  });

  test("primary chooses fewer inline fields", () => {
    expect(inlineFilterCount({ fields: 3, hasSearch: true, primary: 1 })).toBe(1);
    expect(inlineFilterCount({ fields: 2, hasSearch: true, primary: 0 })).toBe(0);
  });

  test("primary never exceeds three fields in total", () => {
    expect(inlineFilterCount({ fields: 4, hasSearch: true, primary: 4 })).toBe(2);
    expect(inlineFilterCount({ fields: 1, hasSearch: true, primary: 3 })).toBe(1);
  });
});
