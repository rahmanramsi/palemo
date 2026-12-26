import type { Division } from "@/api/generated/model/division";
import type { DivisionUpdate } from "@/api/generated/model/divisionUpdate";
import type { MissionInput } from "@/api/generated/model/missionInput";
import { MISSION_TEXT_MAX, MISSIONS_MAX } from "@/features/objectives/missions";
import { textOrNull, VISION_MAX } from "@/features/objectives/schemas";

export type StatementSnapshot = Pick<Division, "id" | "version" | "vision"> & {
  missions: readonly { id: string; text: string }[];
};

export type MissionNotice =
  { kind: "newer"; text: string } | { kind: "added" } | { kind: "archived-elsewhere" };

export type DraftMission = {
  key: string;
  id: string | null;
  text: string;
  savedText: string;
  archived: boolean;
  notice: MissionNotice | null;
};

export type StatementDraft = {
  base: StatementSnapshot;
  vision: string;
  newerVision: string | null;
  missions: readonly DraftMission[];
  nextKey: number;
};

export type DraftChange = { draft: StatementDraft; focusKey: string | null };

export type MissionIssue = "empty" | "too_long" | "too_many";

export const PASTED_LINES_MAX = 100;

const listMarker = /^\s*(?:\d+[.)]|[-•*])\s*/u;

export function textLength(text: string): number {
  return [...text.trim()].length;
}

export function missionLines(pasted: string): string[] {
  return pasted
    .split(/\r\n|\r|\n/u)
    .map((line) => line.replace(listMarker, "").trim())
    .filter((line) => line !== "")
    .slice(0, PASTED_LINES_MAX);
}

function savedRow(mission: { id: string; text: string }): DraftMission {
  return {
    key: mission.id,
    id: mission.id,
    text: mission.text,
    savedText: mission.text,
    archived: false,
    notice: null,
  };
}

function newRows(draft: StatementDraft, texts: readonly string[]): DraftMission[] {
  return texts.map((text, i) => ({
    key: `new-${draft.nextKey + i}`,
    id: null,
    text,
    savedText: "",
    archived: false,
    notice: null,
  }));
}

export function draftOf(division: Division | StatementSnapshot): StatementDraft {
  const base: StatementSnapshot = {
    id: division.id,
    version: division.version,
    vision: division.vision,
    missions: division.missions.map((m) => ({ id: m.id, text: m.text })),
  };
  return {
    base,
    vision: base.vision ?? "",
    newerVision: null,
    missions: base.missions.map(savedRow),
    nextKey: 1,
  };
}

const indexOfKey = (draft: StatementDraft, key: string) =>
  draft.missions.findIndex((m) => m.key === key);

function replaceRow(
  draft: StatementDraft,
  key: string,
  change: (row: DraftMission) => DraftMission,
): StatementDraft {
  return { ...draft, missions: draft.missions.map((m) => (m.key === key ? change(m) : m)) };
}

function insertRows(
  draft: StatementDraft,
  index: number,
  replaced: number,
  texts: readonly string[],
): DraftChange {
  const rows = newRows(draft, texts);
  return {
    draft: {
      ...draft,
      missions: draft.missions.toSpliced(index, replaced, ...rows),
      nextKey: draft.nextKey + rows.length,
    },
    focusKey: rows.at(-1)?.key ?? null,
  };
}

export function activeMissionCount(draft: StatementDraft): number {
  return draft.missions.filter((m) => !m.archived).length;
}

export function missionNumbers(draft: StatementDraft): ReadonlyMap<string, number> {
  const active = draft.missions.filter((m) => !m.archived);
  return new Map(active.map((m, i) => [m.key, i + 1]));
}

export function addMission(draft: StatementDraft, afterKey?: string): DraftChange {
  if (activeMissionCount(draft) >= MISSIONS_MAX) return { draft, focusKey: null };
  const index = afterKey === undefined ? draft.missions.length : indexOfKey(draft, afterKey) + 1;
  return insertRows(draft, index, 0, [""]);
}

export function setMissionText(draft: StatementDraft, key: string, text: string): StatementDraft {
  const oneLine = text.replace(/[\r\n]+/gu, " ");
  return replaceRow(draft, key, (row) => ({ ...row, text: oneLine }));
}

export function pasteMissions(
  draft: StatementDraft,
  key: string,
  pasted: string,
  replacesWholeText: boolean,
): DraftChange | null {
  const lines = missionLines(pasted);
  const index = indexOfKey(draft, key);
  const row = draft.missions[index];
  const [first, ...rest] = lines;
  if (!row || first === undefined || rest.length === 0) return null;
  if (row.text.trim() !== "" && !replacesWholeText) return insertRows(draft, index + 1, 0, lines);
  return insertRows(setMissionText(draft, key, first), index + 1, 0, rest);
}

export function discardMission(draft: StatementDraft, key: string): DraftChange {
  const index = indexOfKey(draft, key);
  const row = draft.missions[index];
  if (!row) return { draft, focusKey: null };
  if (row.id !== null)
    return { draft: replaceRow(draft, key, (m) => ({ ...m, archived: true })), focusKey: null };
  const missions = draft.missions.toSpliced(index, 1);
  const open = (m: DraftMission) => !m.archived;
  const neighbour = missions.slice(0, index).findLast(open) ?? missions.slice(index).find(open);
  return { draft: { ...draft, missions }, focusKey: neighbour?.key ?? null };
}

export function restoreMission(draft: StatementDraft, key: string): StatementDraft {
  return replaceRow(draft, key, (row) => ({ ...row, archived: false }));
}

export function moveMissionToGap(draft: StatementDraft, key: string, gap: number): StatementDraft {
  const from = indexOfKey(draft, key);
  const row = draft.missions[from];
  if (!row) return draft;
  const to = gap > from ? gap - 1 : gap;
  if (to === from) return draft;
  return { ...draft, missions: draft.missions.toSpliced(from, 1).toSpliced(to, 0, row) };
}

export function moveMissionBy(draft: StatementDraft, key: string, step: -1 | 1): StatementDraft {
  const from = indexOfKey(draft, key);
  const open = (m: DraftMission) => !m.archived;
  if (step === -1) {
    const to = draft.missions.slice(0, Math.max(from, 0)).findLastIndex(open);
    return to === -1 ? draft : moveMissionToGap(draft, key, to);
  }
  const next = draft.missions.findIndex((m, i) => i > from && open(m));
  return next === -1 ? draft : moveMissionToGap(draft, key, next + 1);
}

function isBlankNewRow(row: DraftMission): boolean {
  return row.id === null && row.text.trim() === "";
}

function rowsToSave(draft: StatementDraft): DraftMission[] {
  return draft.missions.filter((m) => !m.archived && !isBlankNewRow(m));
}

export function missionIssues(draft: StatementDraft): ReadonlyMap<string, MissionIssue> {
  const issues = new Map<string, MissionIssue>();
  rowsToSave(draft).forEach((row, i) => {
    if (row.text.trim() === "") issues.set(row.key, "empty");
    else if (textLength(row.text) > MISSION_TEXT_MAX) issues.set(row.key, "too_long");
    else if (i >= MISSIONS_MAX) issues.set(row.key, "too_many");
  });
  return issues;
}

export function visionTooLong(draft: StatementDraft): boolean {
  return textLength(draft.vision) > VISION_MAX;
}

export function savedMissionKey(draft: StatementDraft, index: number): string | undefined {
  return rowsToSave(draft)[index]?.key;
}

export function changesOf(draft: StatementDraft): Partial<DivisionUpdate> | null {
  const missions: MissionInput[] = rowsToSave(draft).map((m) =>
    m.id === null ? { text: m.text.trim() } : { id: m.id, text: m.text.trim() },
  );
  const before = draft.base.missions;
  const sameMissions =
    missions.length === before.length &&
    missions.every((m, i) => m.id === before[i]?.id && m.text === before[i]?.text);
  const vision = textOrNull(draft.vision);
  const sameVision = vision === draft.base.vision;
  if (sameMissions && sameVision) return null;
  return { ...(sameVision ? {} : { vision }), ...(sameMissions ? {} : { missions }) };
}

function rebasedRow(row: DraftMission, latestText: string | undefined): DraftMission | null {
  if (row.id === null) return row;
  const typed = row.text.trim() !== row.savedText;
  if (latestText === undefined) {
    if (row.archived || !typed || row.text.trim() === "") return null;
    return { ...row, id: null, savedText: "", notice: { kind: "archived-elsewhere" } };
  }
  if (latestText === row.savedText) return row;
  if (!typed) return { ...row, text: latestText, savedText: latestText };
  const newer: MissionNotice | null =
    row.text.trim() === latestText ? null : { kind: "newer", text: latestText };
  return { ...row, savedText: latestText, notice: newer };
}

function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

function inLatestOrder(
  rows: readonly DraftMission[],
  base: StatementSnapshot,
  latest: StatementSnapshot,
): DraftMission[] {
  const savedRows = rows.filter((m) => m.id !== null);
  const ids = savedRows.map((m) => m.id as string);
  const kept = new Set(ids);
  const baseOrder = base.missions.map((m) => m.id).filter((id) => kept.has(id));
  if (!sameOrder(ids, baseOrder)) return [...rows];
  const byId = new Map(savedRows.map((m) => [m.id, m]));
  const sorted = latest.missions.flatMap((m) => byId.get(m.id) ?? []);
  let next = 0;
  return rows.map((row) => (row.id === null ? row : (sorted[next++] ?? row)));
}

export function rebaseOnLatest(
  draft: StatementDraft,
  division: Division | StatementSnapshot,
): StatementDraft {
  const { base: latest } = draftOf(division);
  const latestText = new Map(latest.missions.map((m) => [m.id, m.text]));
  const known = new Set(draft.base.missions.map((m) => m.id));
  const kept = draft.missions.flatMap(
    (row) => rebasedRow(row, row.id === null ? undefined : latestText.get(row.id)) ?? [],
  );
  const missions = inLatestOrder(kept, draft.base, latest);
  latest.missions.forEach((mission, i) => {
    if (known.has(mission.id)) return;
    const previousId = latest.missions[i - 1]?.id;
    const at = previousId === undefined ? 0 : missions.findIndex((m) => m.id === previousId) + 1;
    missions.splice(at, 0, { ...savedRow(mission), notice: { kind: "added" } });
  });
  const typedVision = textOrNull(draft.vision) !== draft.base.vision;
  const visionChanged = latest.vision !== draft.base.vision;
  const sameVision = textOrNull(draft.vision) === latest.vision;
  return {
    ...draft,
    base: latest,
    vision: typedVision ? draft.vision : (latest.vision ?? ""),
    newerVision:
      typedVision && visionChanged && !sameVision ? (latest.vision ?? "") : draft.newerVision,
    missions,
  };
}
