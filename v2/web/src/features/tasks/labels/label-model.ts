import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import type { Label } from "@/api/generated/model/label";
import type { LabelColor } from "@/api/generated/model/labelColor";
import type { TaskLabel } from "@/api/generated/model/taskLabel";
import { statusToneClass, type StatusTone } from "@/shared/display/status-badge";

export const MAX_LABELS_PER_DIVISION = 30;
export const MAX_LABELS_PER_TASK = 10;
export const LABEL_NAME_MAX = 40;

export const labelColors = [
  "gray",
  "blue",
  "green",
  "yellow",
  "orange",
  "red",
] as const satisfies readonly LabelColor[];

const labelTones: Record<LabelColor, StatusTone> = {
  gray: "neutral",
  blue: "info",
  green: "on_track",
  yellow: "at_risk",
  orange: "late",
  red: "danger",
};

export const labelColorNames: Record<LabelColor, MessageDescriptor> = {
  gray: msg`Gray`,
  blue: msg`Blue`,
  green: msg`Green`,
  yellow: msg`Yellow`,
  orange: msg`Orange`,
  red: msg`Red`,
};

export function labelTone(color: LabelColor): StatusTone {
  return labelTones[color] ?? "neutral";
}

export function labelToneClass(color: LabelColor): string {
  return statusToneClass(labelTone(color));
}

export function normalizeLabelName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

export function byLabelName<T extends Pick<TaskLabel, "name">>(a: T, b: T): number {
  return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
}

export function splitLabels<T>(
  labels: readonly T[],
  max: number | undefined,
): { shown: T[]; hidden: T[] } {
  if (max === undefined || max < 0 || labels.length <= max) {
    return { shown: [...labels], hidden: [] };
  }
  return { shown: labels.slice(0, max), hidden: labels.slice(max) };
}

export function toggleLabelId(
  ids: readonly string[],
  id: string,
  max: number = MAX_LABELS_PER_TASK,
): string[] {
  if (ids.includes(id)) return ids.filter((x) => x !== id);
  if (ids.length >= max) return [...ids];
  return [...ids, id];
}

export function sameLabelIds(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((id) => set.has(id));
}

export function labelsFromIds(ids: readonly string[], available: readonly Label[]): TaskLabel[] {
  const byId = new Map(available.map((l) => [l.id, l]));
  return ids.flatMap((id) => {
    const l = byId.get(id);
    return l ? [{ id: l.id, name: l.name, color: l.color }] : [];
  });
}

export type LabelFilterSource = {
  divisionId: string;
  divisionName: string;
  labels: readonly Label[];
};

export type LabelFilterOption = { value: string; label: string; color: LabelColor };

export type LabelFilterGroup = {
  divisionId: string;
  name: string;
  options: LabelFilterOption[];
};

export function labelFilterGroups(sources: readonly LabelFilterSource[]): {
  grouped: boolean;
  groups: LabelFilterGroup[];
} {
  const seen = new Set<string>();
  const groups: LabelFilterGroup[] = [];
  for (const source of sources) {
    if (seen.has(source.divisionId)) continue;
    seen.add(source.divisionId);
    const options = source.labels
      .toSorted(byLabelName)
      .map((l) => ({ value: l.id, label: l.name, color: l.color }));
    if (options.length > 0) {
      groups.push({ divisionId: source.divisionId, name: source.divisionName, options });
    }
  }
  return { grouped: groups.length > 1, groups };
}
