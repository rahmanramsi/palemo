import type { Pin } from "@/api/generated/model/pin";
import type { PinItemType } from "@/api/generated/model/pinItemType";

const PINS_SHOWN = 5;

export function visiblePins<T>(
  pins: readonly T[],
  expanded: boolean,
): { shown: readonly T[]; hidden: number } {
  const hidden = Math.max(0, pins.length - PINS_SHOWN);
  return { shown: expanded ? pins : pins.slice(0, PINS_SHOWN), hidden };
}

export function openTaskRefOf(pathname: string): string | null {
  const page = /^\/tasks\/([^/]+)\/?$/.exec(pathname)?.[1];
  return page ? decodeURIComponent(page) : null;
}

export function openDocumentIdOf(pathname: string): string | null {
  return /^\/knowledge\/([^/]+)\/?$/.exec(pathname)?.[1]?.toLowerCase() ?? null;
}

export interface OpenPin {
  pinId: string;
  projectId: string | null;
}

export interface ProjectClick {
  projectId: string;
  from: "pin" | "project-row";
}

type PinnedItem = Pick<Pin, "id" | "item_type" | "task" | "project" | "knowledge">;

export function openPinOf(
  shown: readonly PinnedItem[],
  openTaskId: string | null,
  openProjectId: string | null,
  openDocumentId: string | null = null,
): OpenPin | null {
  const find = (type: PinItemType, itemId: string | null) =>
    itemId
      ? shown.find((pin) => pin.item_type === type && pinnedItemIdOf(pin) === itemId)
      : undefined;
  const task = find("task", openTaskId);
  if (task) return { pinId: task.id, projectId: null };
  const document = find("knowledge", openDocumentId);
  if (document) return { pinId: document.id, projectId: null };
  const project = find("project", openProjectId);
  return project ? { pinId: project.id, projectId: openProjectId } : null;
}

export function activePinOf(open: OpenPin | null, click: ProjectClick | null): string | null {
  if (!open) return null;
  const openedFromProjectRow =
    open.projectId !== null && click?.projectId === open.projectId && click.from === "project-row";
  return openedFromProjectRow ? null : open.pinId;
}

export function positionBetween(after: number | null, before: number | null): number {
  if (after !== null && before !== null) return (after + before) / 2;
  if (after !== null) return after + 1;
  if (before !== null) return before - 1;
  return 0;
}

export interface PinMovePlan<T> {
  pins: T[];
  pinId: string;
  afterId: string | null;
  beforeId: string | null;
  position: number;
}

export function planPinMove<T extends Pick<Pin, "id" | "position">>(
  pins: readonly T[],
  pinId: string,
  slot: number,
): PinMovePlan<T> | null {
  const from = pins.findIndex((pin) => pin.id === pinId);
  const moved = pins[from];
  if (!moved) return null;
  const clamped = Math.max(0, Math.min(slot, pins.length));
  const index = clamped > from ? clamped - 1 : clamped;
  if (index === from) return null;
  const others = pins.filter((pin) => pin.id !== pinId);
  const after = others[index - 1] ?? null;
  const before = others[index] ?? null;
  const position = positionBetween(after?.position ?? null, before?.position ?? null);
  const next = [...others.slice(0, index), { ...moved, position }, ...others.slice(index)];
  return { pins: next, pinId, afterId: after?.id ?? null, beforeId: before?.id ?? null, position };
}

export function orderByIds<T extends Pick<Pin, "id">>(
  pins: readonly T[],
  ids: readonly string[] | null,
): readonly T[] {
  if (!ids) return pins;
  const byId = new Map(pins.map((pin) => [pin.id, pin]));
  const ordered = ids.flatMap((id) => {
    const pin = byId.get(id);
    return pin ? [pin] : [];
  });
  const known = new Set(ids);
  return [...ordered, ...pins.filter((pin) => !known.has(pin.id))];
}

export function sortPins<T extends Pick<Pin, "id" | "position">>(pins: readonly T[]): T[] {
  return [...pins].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
}

export function findPin<T extends Pick<Pin, "item_type" | "item_id">>(
  pins: readonly T[] | undefined,
  itemType: PinItemType,
  itemId: string,
): T | null {
  const id = itemId.toLowerCase();
  return (
    pins?.find((pin) => pin.item_type === itemType && pin.item_id.toLowerCase() === id) ?? null
  );
}

function pinnedItemIdOf(pin: Omit<PinnedItem, "id">): string | null {
  return pin[pin.item_type]?.id.toLowerCase() ?? null;
}

export function canPinItem(item: {
  itemType?: PinItemType;
  divisionId: string;
  activeDivisionId: string | null | undefined;
  parentTaskId?: string | null;
}): boolean {
  if (!item.activeDivisionId) return false;
  if (item.itemType === "knowledge") return true;
  if (item.parentTaskId) return false;
  return item.divisionId.toLowerCase() === item.activeDivisionId.toLowerCase();
}
