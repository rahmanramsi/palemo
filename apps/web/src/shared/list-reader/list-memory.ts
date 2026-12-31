import type { Folds } from "@/shared/list-reader/model";
import type { FocusTarget } from "@/shared/list-reader/types";

const maxLists = 40;
const remountWindowMs = 1000;

interface ListMemory {
  top: number;
  folds: Folds;
  revealed: string | null;
}

const lists = new Map<string, ListMemory>();

export function recallList(name: string): ListMemory {
  return lists.get(name) ?? { top: 0, folds: {}, revealed: null };
}

export function rememberList(name: string, patch: Partial<ListMemory>): void {
  const next = { ...recallList(name), ...patch };
  lists.delete(name);
  lists.set(name, next);
  const oldest = lists.keys().next().value;
  if (lists.size > maxLists && oldest !== undefined) lists.delete(oldest);
}

let wanted: { key: string; target: FocusTarget } | null = null;

export function wantFocus(key: string, target: FocusTarget): void {
  wanted = { key, target };
}

export function takeWantedFocus(key: string | null): FocusTarget | null {
  const target = wanted && wanted.key === key ? wanted.target : null;
  wanted = null;
  return target;
}

let left: { name: string; key: string; at: number } | null = null;

export function noteLeftReader(name: string, key: string, now: number): void {
  left = { name, key, at: now };
}

export function takeLeftReader(name: string, now: number): string | null {
  const key = left && left.name === name && now - left.at < remountWindowMs ? left.key : null;
  left = null;
  return key;
}
