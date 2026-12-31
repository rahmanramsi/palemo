import { describe, expect, test } from "bun:test";

import {
  panelParam,
  panelStackText,
  parsePanelRef,
  parsePanelStack,
  stackWith,
  type PanelRef,
} from "@/features/dashboard/panel/panel-ref";

const a = "01a2c96d-6707-77f4-b9c8-f66d1598a772";
const b = "01a2c96d-6738-73f8-9c30-42df7ba5eed3";
const division: PanelRef = { kind: "division", id: b };
const kpi: PanelRef = { kind: "kpi", id: a };
const person: PanelRef = { kind: "person", id: a, divisionId: b };

describe("side panel in the address", () => {
  test("survives a round trip", () => {
    const stack = [division, person, kpi];
    expect(parsePanelStack(panelStackText(stack))).toEqual(stack);
    expect(panelStackText([])).toBeUndefined();
  });

  test("rejects anything else", () => {
    for (const text of ["", "kpi", "kpi.x", `task.${a}`, `person.${a}`, `kpi.${a}.${b}`])
      expect(parsePanelRef(text)).toBeNull();
    for (const value of [undefined, 1, "", `kpi.${a}_kpi.x`, Array(7).fill(`kpi.${a}`).join("_")])
      expect(panelParam.parse(value)).toBeUndefined();
  });

  test("opening a record already behind the panel goes back to it", () => {
    expect(stackWith([division, person], kpi)).toEqual([division, person, kpi]);
    expect(stackWith([division, person, kpi], person)).toEqual([division, person]);
  });

  test("stays within the depth the address accepts", () => {
    const many = Array.from({ length: 9 }, (_, i): PanelRef => ({
      kind: "kpi",
      id: a.slice(0, -1) + i,
    })).reduce<PanelRef[]>(stackWith, []);
    expect(many).toHaveLength(6);
    expect(parsePanelStack(panelStackText(many))).toEqual(many);
  });
});
