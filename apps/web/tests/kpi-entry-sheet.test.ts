import { describe, expect, test } from "bun:test";

import { ApiError } from "../src/api/errors";
import type { Kpi } from "../src/api/generated/model/kpi";
import type { KpiCheckin } from "../src/api/generated/model/kpiCheckin";
import type { KpiCheckinUpsert } from "../src/api/generated/model/kpiCheckinUpsert";
import type { KpiWithObjective } from "../src/api/generated/model/kpiWithObjective";
import {
  dueTargets,
  earlyTarget,
  reduceDrafts,
  sheetRows,
  withoutDueRow,
  type EntryDrafts,
  type EntryProblem,
} from "../src/features/my-kpis/entry-state";
import {
  createEntryKeys,
  saveEntries,
  SAVES_AT_ONCE,
  undoEntries,
  type EntryEvidence,
} from "../src/features/my-kpis/save-entries";
import { selectedItemKey } from "../src/features/my-kpis/selection";

const month = (n: number) => {
  const label = `2026-${String(n).padStart(2, "0")}`;
  return { label, start: `${label}-01`, end: `${label}-28`, index: n };
};

const item = (id: string, patch: Partial<Kpi> = {}): KpiWithObjective => ({
  kpi: {
    id,
    name: `KPI ${id}`,
    unit: "%",
    position: 0,
    needs_checkin: true,
    current_period: month(12),
    last_checkin_period: month(10),
    periods_to_fill: [{ period: month(12), overdue: false }],
    permissions: { can_checkin: true },
    ...patch,
  } as Kpi,
  objective: { id: "o1", name: "Objective", year: 2026, division_id: "d1" },
});

const targetsOf = (count: number) =>
  Array.from({ length: count }, (_, i) => dueTargets(item(`k${i}`))[0]!);

const problem = (status: number, code: string) => new ApiError({ status, code, title: code });

describe("selection", () => {
  const rows = sheetRows(
    [
      item("a", {
        periods_to_fill: [
          { period: month(11), overdue: true },
          { period: month(12), overdue: false },
        ],
      }),
    ],
    {},
    new Set(),
  );

  test("the period picks the row, otherwise the first row of the KPI", () => {
    expect(selectedItemKey(rows, "a", "2026-12-01")).toBe("a|2026-12-01");
    expect(selectedItemKey(rows, "a", "2026-05-01")).toBe("a|2026-11-01");
    expect(selectedItemKey(rows, "a", undefined)).toBe("a|2026-11-01");
  });

  test("a KPI without a row is selected by its own id", () => {
    expect(selectedItemKey(rows, "z", "2026-12-01")).toBe("z");
    expect(selectedItemKey(rows, undefined, undefined)).toBeNull();
  });
});

describe("rows", () => {
  test("one row per KPI and period, overdue first", () => {
    const late = item("b", {
      periods_to_fill: [
        { period: month(11), overdue: true },
        { period: month(12), overdue: false },
      ],
    });
    const rows = sheetRows([item("a"), late], {}, new Set());
    expect(rows.map((r) => r.target.key)).toEqual(["b|2026-11-01", "a|2026-12-01", "b|2026-12-01"]);
  });

  test("in January last year's open period is a row and not one of the other KPIs", () => {
    const december = item("a");
    const closed = item("b", { periods_to_fill: [] });
    const denied = item("c", { permissions: { can_checkin: false } as Kpi["permissions"] });
    const thisYear = { ...item("d", { periods_to_fill: [] }) };
    thisYear.objective = { ...thisYear.objective, year: 2027 };
    const due = [december, closed, denied, thisYear];
    expect(sheetRows(due, {}, new Set()).map((r) => r.target.key)).toEqual(["a|2026-12-01"]);
    expect(withoutDueRow(due, 2027)).toEqual([thisYear]);
    expect(withoutDueRow(due, 2026)).toEqual([closed, denied]);
  });

  test("the server decides who may fill and which period is open", () => {
    const denied = { permissions: { can_checkin: false } as Kpi["permissions"] };
    expect(dueTargets(item("a", denied))).toEqual([]);
    expect(earlyTarget(item("a", { ...denied, needs_checkin: false }))).toBeNull();
    expect(earlyTarget(item("a", { needs_checkin: false, current_period: null }))).toBeNull();
    expect(
      earlyTarget(item("a", { needs_checkin: false, last_checkin_period: month(12) })),
    ).toBeNull();
    expect(earlyTarget(item("a", { needs_checkin: false }))?.period.label).toBe("2026-12");
  });

  test("a row with typed text stays when the server no longer lists it", () => {
    const [target] = targetsOf(1);
    const drafts = reduceDrafts({}, { type: "text", target: target!, text: "82" });
    expect(sheetRows([], drafts, new Set())).toEqual([{ target: target!, stillDue: false }]);
    expect(sheetRows([], drafts, new Set([target!.key]))).toEqual([]);
    const cleared = reduceDrafts(drafts, { type: "text", target: target!, text: "" });
    expect(sheetRows([], cleared, new Set())).toEqual([]);
  });

  test("typing clears a failed request but not a period filled by someone else", () => {
    const [target] = targetsOf(1);
    const after = (failure: EntryProblem) => {
      const failed = reduceDrafts({}, { type: "problem", target: target!, problem: failure });
      return reduceDrafts(failed, { type: "text", target: target!, text: "9" })[target!.key];
    };
    expect(after({ kind: "request", error: null })?.problem).toBeNull();
    expect(after({ kind: "taken" })?.problem).toEqual({ kind: "taken" });
  });

  test("adding evidence answers the missing evidence problem", () => {
    const [target] = targetsOf(1);
    const missing: EntryDrafts = reduceDrafts(
      {},
      { type: "problem", target: target!, problem: { kind: "evidence_missing" } },
    );
    const added = reduceDrafts(missing, { type: "evidence", target: target!, count: 1 });
    expect(added[target!.key]?.problem).toBeNull();
  });
});

describe("saving", () => {
  const run = async (
    count: number,
    send: (id: string, body: KpiCheckinUpsert, key: string) => Promise<unknown>,
    {
      keys = createEntryKeys(),
      evidence = () => undefined as EntryEvidence | undefined,
    }: {
      keys?: ReturnType<typeof createEntryKeys>;
      evidence?: (key: string) => EntryEvidence | undefined;
    } = {},
  ) => {
    const problems = new Map<string, EntryProblem>();
    const result = await saveEntries({
      entries: targetsOf(count).map((target) => ({ target, value: 82, note: null })),
      evidenceOf: evidence,
      keys,
      send: async (target, body, key) => {
        await send(target.kpi.id, body, key);
        return { id: `checkin-${target.kpi.id}`, kpi_id: target.kpi.id } as KpiCheckin;
      },
      onSettled: (target, failure) => {
        if (failure) problems.set(target.kpi.id, failure);
      },
    });
    return { ...result, problems };
  };

  test("never more than the allowed number at a time, and never replaces a value", async () => {
    let active = 0;
    let peak = 0;
    const { saved } = await run(10, async (_id, body) => {
      expect(body.create_only).toBe(true);
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active--;
    });
    expect(saved).toHaveLength(10);
    expect(peak).toBe(SAVES_AT_ONCE);
  });

  test("a failed row keeps its reason and the others are saved", async () => {
    const { saved, failed, problems } = await run(4, async (id) => {
      if (id === "k1") throw problem(409, "checkin_exists");
      if (id === "k2") throw problem(0, "network_error");
    });
    expect(saved.map(({ target }) => target.kpi.id)).toEqual(["k0", "k3"]);
    expect(saved.map(({ checkin }) => checkin.id)).toEqual(["checkin-k0", "checkin-k3"]);
    expect(failed.map((t) => t.kpi.id)).toEqual(["k1", "k2"]);
    expect(problems.get("k1")).toEqual({ kind: "taken" });
    expect(problems.get("k2")?.kind).toBe("request");
  });

  test("undo removes every saved actual and keeps the first failure", async () => {
    const { saved } = await run(3, async () => undefined);
    const removed: string[] = [];
    expect(await undoEntries(saved, async (checkin) => removed.push(checkin.id))).toBeNull();
    expect(removed).toEqual(["checkin-k0", "checkin-k1", "checkin-k2"]);
    const stale = problem(412, "version_mismatch");
    const failure = await undoEntries(saved, async (checkin) => {
      if (checkin.kpi_id === "k1") throw stale;
    });
    expect(failure?.error).toBe(stale);
  });

  test("retrying the same value reuses the key, a changed value gets a new one", async () => {
    const keys = createEntryKeys();
    const used: string[] = [];
    const lostAnswer = async (_id: string, _body: KpiCheckinUpsert, key: string) => {
      used.push(key);
      throw problem(0, "network_error");
    };
    await run(1, lostAnswer, { keys });
    await run(1, lostAnswer, { keys });
    expect(used[0]).toBe(used[1]!);
    const body = { period_start: "2026-12-01", value: 83, note: null, create_only: true };
    expect(keys.keyFor("k0|2026-12-01", body)).not.toBe(used[0]!);
  });

  test("evidence that fails to upload stops only its own row", async () => {
    const sent: string[] = [];
    const evidence = (key: string): EntryEvidence => ({
      count: 1,
      stage: async () => ({
        evidence: [{ kind: "file", file_id: "f1" }],
        failed: key.startsWith("k0") ? 1 : 0,
      }),
    });
    const { problems } = await run(
      2,
      async (id, body) => {
        sent.push(id);
        expect(body.evidence).toHaveLength(1);
      },
      { evidence },
    );
    expect(sent).toEqual(["k1"]);
    expect(problems.get("k0")).toEqual({ kind: "evidence_failed" });
  });
});
