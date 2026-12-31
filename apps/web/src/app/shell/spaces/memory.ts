import { useMemo, useSyncExternalStore } from "react";

import { readPreference, writePreference } from "@/app/preferences-storage";
import {
  appSpaceIds,
  goalsTabs,
  type AppSpace,
  type GoalsTab,
  type ShellSpace,
} from "@/app/shell/shell-model";

const PREFIX = "palemo-spaces:";
const MAX_ADDRESS_LENGTH = 2048;
const DIVISIONS_KEPT = 12;
const NO_DIVISION = "none";

export interface SpacesOwner {
  tenantId: string;
  userId: string;
}

interface SpacesScope extends SpacesOwner {
  divisionId: string | null;
}

type Addresses = Partial<Record<AppSpace, string>>;

export interface SpacesMemory {
  space: AppSpace | null;
  goals: GoalsTab | null;
  console: string | null;
  divisions: readonly { id: string; addresses: Addresses }[];
}

const nothing: SpacesMemory = { space: null, goals: null, console: null, divisions: [] };

export const spacesKey = ({ tenantId, userId }: SpacesOwner) => `${PREFIX}${tenantId}:${userId}`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function storableAddress(value: unknown): string | null {
  if (typeof value !== "string" || value.length > MAX_ADDRESS_LENGTH) return null;
  return /^\/(?![/\\])[^\u0000-\u001f\u007f\\]*$/.test(value) ? value : null;
}

function addressesOf(value: unknown): Addresses {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    appSpaceIds.flatMap((space) => {
      const address = storableAddress(value[space]);
      return address ? [[space, address]] : [];
    }),
  );
}

export function parseSpaces(raw: string | null): SpacesMemory {
  if (!raw) return nothing;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return nothing;
  }
  if (!isRecord(value)) return nothing;
  const divisions = Array.isArray(value["divisions"]) ? value["divisions"] : [];
  return {
    space: appSpaceIds.find((space) => space === value["space"]) ?? null,
    goals: goalsTabs.find((tab) => tab === value["goals"]) ?? null,
    console: storableAddress(value["console"]),
    divisions: divisions
      .flatMap((entry) =>
        isRecord(entry) && typeof entry["id"] === "string"
          ? [{ id: entry["id"], addresses: addressesOf(entry["addresses"]) }]
          : [],
      )
      .slice(0, DIVISIONS_KEPT),
  };
}

export function rememberedAddress(
  memory: SpacesMemory,
  space: ShellSpace,
  divisionId: string | null,
): string | null {
  if (space === "console") return memory.console;
  const id = divisionId ?? NO_DIVISION;
  return memory.divisions.find((entry) => entry.id === id)?.addresses[space] ?? null;
}

export function withAddress(
  memory: SpacesMemory,
  space: ShellSpace,
  divisionId: string | null,
  address: string | null,
): SpacesMemory {
  const kept = storableAddress(address);
  if (space === "console") return { ...memory, console: kept };
  const id = divisionId ?? NO_DIVISION;
  const addresses = { ...memory.divisions.find((entry) => entry.id === id)?.addresses };
  if (kept) addresses[space] = kept;
  else delete addresses[space];
  return {
    ...memory,
    divisions: [{ id, addresses }, ...memory.divisions.filter((entry) => entry.id !== id)].slice(
      0,
      DIVISIONS_KEPT,
    ),
  };
}

const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function readSpaces(owner: SpacesOwner): SpacesMemory {
  return parseSpaces(readPreference(spacesKey(owner)));
}

export function updateSpaces(
  owner: SpacesOwner,
  change: (memory: SpacesMemory) => SpacesMemory,
): void {
  const key = spacesKey(owner);
  const before = readPreference(key);
  const after = JSON.stringify(change(parseSpaces(before)));
  if (after === before) return;
  writePreference(key, after);
  notify();
}

export function useSpacesMemory(owner: SpacesOwner | null): SpacesMemory {
  const key = owner ? spacesKey(owner) : null;
  const raw = useSyncExternalStore(
    subscribe,
    () => (key ? readPreference(key) : null),
    () => null,
  );
  return useMemo(() => parseSpaces(raw), [raw]);
}

function clearKeys(matches: (key: string) => boolean): void {
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith(PREFIX) && matches(key)) window.localStorage.removeItem(key);
    }
  } catch {}
  notify();
}

export function clearSpaces(): void {
  clearKeys(() => true);
}

export function clearSpacesOfOthers(owner: SpacesOwner): void {
  const own = spacesKey(owner);
  clearKeys((key) => key !== own);
}
