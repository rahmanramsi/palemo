import { describe, expect, test } from "bun:test";

import { overdueTally } from "@/features/people/person-load";
import { parsePersonRef, personRefText } from "@/features/people/person-ref";

const id = "01a2c96d-6707-77f4-b9c8-f66d1598a772";
const divisionId = "01a2c96d-6738-73f8-9c30-42df7ba5eed3";

describe("person in the address", () => {
  test("survives a round trip", () => {
    expect(parsePersonRef(personRefText({ id, divisionId }))).toEqual({ id, divisionId });
  });

  test("rejects anything else", () => {
    for (const value of [undefined, "", id, `${id}.`, `${id}.x`, `${id}.${divisionId}.${id}`])
      expect(parsePersonRef(value)).toBeNull();
  });
});

describe("overdue tasks of a person", () => {
  const late = { due_date: "2020-01-01" };
  const later = { due_date: "2099-01-01" };

  test("is exact once a task that is not overdue is loaded", () => {
    expect(overdueTally([late, late, later], true)).toEqual({ count: 2, more: false });
  });

  test("is a minimum while every loaded task is overdue and more follow", () => {
    expect(overdueTally([late, late], true)).toEqual({ count: 2, more: true });
    expect(overdueTally([late, late], false)).toEqual({ count: 2, more: false });
  });

  test("leaves out tasks without a due date", () => {
    expect(overdueTally([{ due_date: null }], false)).toEqual({ count: 0, more: false });
  });
});
