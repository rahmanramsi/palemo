import type { Kpi } from "@/api/generated/model/kpi";
import type { KpiObjectiveRef } from "@/api/generated/model/kpiObjectiveRef";
import type { KpiPeriod } from "@/api/generated/model/kpiPeriod";
import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";

export type EntryTarget = {
  key: string;
  kpi: Kpi;
  objective: KpiObjectiveRef;
  period: KpiPeriod;
  overdue: boolean;
};

export type EntryProblem =
  | { kind: "taken" }
  | { kind: "value_missing" }
  | { kind: "evidence_missing" }
  | { kind: "evidence_failed" }
  | { kind: "several_columns" }
  | { kind: "request"; error: unknown };

export type EntryDraft = {
  target: EntryTarget;
  text: string;
  note: string;
  evidenceCount: number;
  left: boolean;
  phase: "editing" | "saving" | "saved";
  problem: EntryProblem | null;
};

export type EntryDrafts = Readonly<Record<string, EntryDraft>>;

export type EntryAction =
  | { type: "text"; target: EntryTarget; text: string }
  | { type: "note"; target: EntryTarget; note: string }
  | { type: "evidence"; target: EntryTarget; count: number }
  | { type: "left"; key: string }
  | { type: "problem"; target: EntryTarget; problem: EntryProblem }
  | { type: "taken"; key: string }
  | { type: "phase"; keys: readonly string[]; phase: EntryDraft["phase"] }
  | { type: "drop"; keys: readonly string[] };

export function entryKey(kpiId: string, periodStart: string): string {
  return `${kpiId}|${periodStart}`;
}

export function canFill(kpi: Kpi): boolean {
  return kpi.permissions?.can_checkin === true;
}

export function dueTargets({ kpi, objective }: KpiWithObjective): EntryTarget[] {
  if (!canFill(kpi)) return [];
  return kpi.periods_to_fill.map(({ period, overdue }) => ({
    key: entryKey(kpi.id, period.start),
    kpi,
    objective,
    period,
    overdue,
  }));
}

export function withoutDueRow(due: readonly KpiWithObjective[], year: number): KpiWithObjective[] {
  return due.filter((item) => item.objective.year === year && dueTargets(item).length === 0);
}

export function earlyTarget({ kpi, objective }: KpiWithObjective): EntryTarget | null {
  const period = kpi.current_period;
  if (!canFill(kpi) || !period || kpi.needs_checkin) return null;
  if (kpi.last_checkin_period?.start === period.start) return null;
  return { key: entryKey(kpi.id, period.start), kpi, objective, period, overdue: false };
}

export function isHeld(draft: EntryDraft | undefined): draft is EntryDraft {
  if (!draft) return false;
  return draft.text.trim() !== "" || draft.note.trim() !== "" || draft.evidenceCount > 0;
}

export function isUnsaved(draft: EntryDraft | undefined): draft is EntryDraft {
  return isHeld(draft) && draft.phase !== "saved";
}

function compareTargets(a: EntryTarget, b: EntryTarget): number {
  return (
    Number(b.overdue) - Number(a.overdue) ||
    a.objective.name.localeCompare(b.objective.name) ||
    a.objective.id.localeCompare(b.objective.id) ||
    a.kpi.position - b.kpi.position ||
    a.kpi.id.localeCompare(b.kpi.id) ||
    a.period.start.localeCompare(b.period.start)
  );
}

export type SheetRow = { target: EntryTarget; stillDue: boolean };

export function sheetRows(
  due: readonly KpiWithObjective[],
  drafts: EntryDrafts,
  keysShownElsewhere: ReadonlySet<string>,
): SheetRow[] {
  const rows = new Map<string, SheetRow>();
  for (const target of due.flatMap(dueTargets)) rows.set(target.key, { target, stillDue: true });
  for (const [key, draft] of Object.entries(drafts)) {
    if (rows.has(key) || keysShownElsewhere.has(key) || !isHeld(draft)) continue;
    rows.set(key, { target: draft.target, stillDue: false });
  }
  return [...rows.values()].toSorted((a, b) => compareTargets(a.target, b.target));
}

function blankDraft(target: EntryTarget): EntryDraft {
  return {
    target,
    text: "",
    note: "",
    evidenceCount: 0,
    left: false,
    phase: "editing",
    problem: null,
  };
}

function patch(
  drafts: EntryDrafts,
  key: string,
  change: Partial<EntryDraft>,
  target?: EntryTarget,
): EntryDrafts {
  const current = drafts[key] ?? (target ? blankDraft(target) : undefined);
  if (!current) return drafts;
  return { ...drafts, [key]: { ...current, ...change } };
}

function keptProblem(draft: EntryDraft | undefined): EntryProblem | null {
  return draft?.problem?.kind === "taken" ? draft.problem : null;
}

export function reduceDrafts(drafts: EntryDrafts, action: EntryAction): EntryDrafts {
  switch (action.type) {
    case "text": {
      const { key } = action.target;
      const change = { text: action.text, left: false, problem: keptProblem(drafts[key]) };
      return patch(drafts, key, change, action.target);
    }
    case "note":
      return patch(drafts, action.target.key, { note: action.note }, action.target);
    case "evidence": {
      const { key } = action.target;
      if ((drafts[key]?.evidenceCount ?? 0) === action.count) return drafts;
      const problem = drafts[key]?.problem ?? null;
      const answered = action.count > 0 && problem?.kind === "evidence_missing";
      const change = { evidenceCount: action.count, problem: answered ? null : problem };
      return patch(drafts, key, change, action.target);
    }
    case "left":
      return patch(drafts, action.key, { left: true });
    case "problem":
      return patch(
        drafts,
        action.target.key,
        { problem: action.problem, phase: "editing" },
        action.target,
      );
    case "taken":
      return patch(drafts, action.key, { problem: { kind: "taken" }, phase: "editing" });
    case "phase":
      return action.keys.reduce((next, key) => patch(next, key, { phase: action.phase }), drafts);
    case "drop": {
      const dropped = new Set(action.keys);
      return Object.fromEntries(Object.entries(drafts).filter(([key]) => !dropped.has(key)));
    }
  }
}
