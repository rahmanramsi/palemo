import { useState } from "react";

import { readPreference, writePreference } from "@/app/preferences-storage";

export const COLLAPSED_MISSION_GROUPS_KEY = "palemo-objective-mission-groups";
export const COLLAPSED_MISSION_GROUPS_MAX = 200;

export function missionGroupKey(divisionId: string, year: number, missionId: string): string {
  return `${divisionId}:${year}:${missionId}`;
}

export function parseCollapsedGroups(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value
      .filter((item): item is string => typeof item === "string" && item.length <= 200)
      .slice(-COLLAPSED_MISSION_GROUPS_MAX);
  } catch {
    return [];
  }
}

export function toggleCollapsedGroup(list: readonly string[], key: string): string[] {
  if (list.includes(key)) return list.filter((item) => item !== key);
  return [...list, key].slice(-COLLAPSED_MISSION_GROUPS_MAX);
}

export function useCollapsedMissionGroups(divisionId: string, year: number) {
  const [collapsed, setCollapsed] = useState<string[]>(() =>
    parseCollapsedGroups(readPreference(COLLAPSED_MISSION_GROUPS_KEY)),
  );
  return {
    isCollapsed: (missionId: string) =>
      collapsed.includes(missionGroupKey(divisionId, year, missionId)),
    toggle: (missionId: string) => {
      const latest = parseCollapsedGroups(readPreference(COLLAPSED_MISSION_GROUPS_KEY));
      const next = toggleCollapsedGroup(latest, missionGroupKey(divisionId, year, missionId));
      writePreference(COLLAPSED_MISSION_GROUPS_KEY, JSON.stringify(next));
      setCollapsed(next);
    },
  };
}
