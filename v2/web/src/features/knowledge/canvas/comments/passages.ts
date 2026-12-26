import type {
  CanvasData,
  CanvasDocument,
  CanvasEditorInstance,
  CanvasElement,
} from "@/features/knowledge/canvas/editor-library";

const PARAGRAPH_START = "\u200b";
const NOT_TEXT = "\ufffc";
const TEXT_TYPES = new Set(["text", "hyperlink", "superscript", "subscript"]);
const CONTEXT_LENGTH = 24;
const ANCHOR_LENGTH = 160;
const GROUP_ID = /^pc-([0-9a-z]+)-/;

export type Place = { list: number; start: number; end: number };

export type Passage = Place & { text: string; before: string; after: string };

export function newGroupId(now: number = Date.now()): string {
  return `pc-${now.toString(36)}-${crypto.randomUUID().replaceAll("-", "")}`;
}

export function groupMadeAt(groupId: string): number {
  const made = GROUP_ID.exec(groupId)?.[1];
  return made === undefined ? 0 : parseInt(made, 36);
}

function* cellLists(elements: readonly CanvasElement[]): Generator<CanvasElement[]> {
  for (const { trList } of elements) {
    for (const row of trList ?? []) {
      for (const cell of row.tdList) {
        yield cell.value;
        yield* cellLists(cell.value);
      }
    }
  }
}

function* textLists(main: CanvasElement[]): Generator<CanvasElement[]> {
  yield main;
  yield* cellLists(main);
}

function letterOf({ type, value }: CanvasElement): string {
  if (type === undefined || TEXT_TYPES.has(type)) return value;
  return type === "tab" ? "\t" : NOT_TEXT;
}

function textOf(elements: readonly CanvasElement[]): string {
  let text = "";
  for (const element of elements) text += letterOf(element);
  return text;
}

function isBlank(element: CanvasElement): boolean {
  const letter = letterOf(element);
  return letter === PARAGRAPH_START || letter === NOT_TEXT || letter.trim() === "";
}

type Reading = { text: string; lists: { elements: CanvasElement[]; from: number[] }[] };

function readText(main: CanvasElement[]): Reading {
  const reading: Reading = { text: "", lists: [] };
  const read = (elements: CanvasElement[]) => {
    const from: number[] = [];
    reading.lists.push({ elements, from });
    for (const element of elements) {
      from.push(reading.text.length);
      reading.text += letterOf(element);
      for (const row of element.trList ?? []) {
        for (const cell of row.tdList) {
          read(cell.value);
          reading.text += NOT_TEXT;
        }
      }
    }
    from.push(reading.text.length);
  };
  read(main);
  return reading;
}

function passageIn({ text, lists }: Reading, { list, start, end }: Place): Passage | null {
  const read = lists[list];
  if (!read) return null;
  const { elements, from } = read;
  let first = start;
  let last = end;
  while (first < last && isBlank(elements[first] as CanvasElement)) first++;
  while (last > first && isBlank(elements[last - 1] as CanvasElement)) last--;
  if (first === last) return null;
  const startsAt = from[first] as number;
  const endsAt = from[last] as number;
  return {
    list,
    start: first,
    end: last,
    text: textOf(elements.slice(first, last)),
    before: text.slice(Math.max(0, startsAt - CONTEXT_LENGTH), startsAt),
    after: text.slice(endsAt, endsAt + CONTEXT_LENGTH),
  };
}

export function hasTextSelected({ command, draw }: CanvasEditorInstance): boolean {
  const { startIndex, endIndex, isCrossRowCol } = command.getRange();
  if (startIndex < 0 || startIndex === endIndex || isCrossRowCol) return false;
  const selected = draw.getElementList();
  for (let index = startIndex + 1; index <= endIndex; index++) {
    const element = selected[index];
    if (element && !isBlank(element)) return true;
  }
  return false;
}

export function selectedPassage({ command, draw }: CanvasEditorInstance): Passage | null {
  const { startIndex, endIndex, isCrossRowCol } = command.getRange();
  if (startIndex < 0 || startIndex === endIndex || isCrossRowCol) return null;
  const selected = draw.getElementList();
  const reading = readText(draw.getOriginalMainElementList());
  const list = reading.lists.findIndex(({ elements }) => elements === selected);
  return passageIn(reading, { list, start: startIndex + 1, end: endIndex + 1 });
}

export function anchorText({ text }: Passage): string {
  const words = text.replace(/[\u200b\ufffc\s]+/gu, " ").trim();
  return [...words].slice(0, ANCHOR_LENGTH).join("").trim();
}

function nearness(found: Passage, wanted: Passage): number {
  const context = Number(found.before === wanted.before) + Number(found.after === wanted.after);
  const distance =
    Math.abs(found.list - wanted.list) * 10_000_000 + Math.abs(found.start - wanted.start);
  return context * 1_000_000_000_000 - distance;
}

function hasSameSurroundings(found: Passage, wanted: Passage): boolean {
  return found.before === wanted.before || found.after === wanted.after;
}

export function findPassage(main: CanvasElement[], wanted: Passage): Place | null {
  let best: Passage | null = null;
  const reading = readText(main);
  reading.lists.forEach(({ elements }, list) => {
    const text = textOf(elements);
    let at = text.indexOf(wanted.text);
    if (at < 0) return;
    const indexAt = new Map<number, number>();
    let length = 0;
    elements.forEach((element, index) => {
      indexAt.set(length, index);
      length += letterOf(element).length;
    });
    indexAt.set(length, elements.length);
    for (; at >= 0; at = text.indexOf(wanted.text, at + 1)) {
      const start = indexAt.get(at);
      const end = indexAt.get(at + wanted.text.length);
      const found =
        start === undefined || end === undefined ? null : passageIn(reading, { list, start, end });
      if (!found || !hasSameSurroundings(found, wanted)) continue;
      if (!best || nearness(found, wanted) > nearness(best, wanted)) best = found;
    }
  });
  return best;
}

function elementsAt(main: CanvasElement[], place: Place): CanvasElement[] {
  let list = 0;
  for (const elements of textLists(main)) {
    if (list++ === place.list) return elements.slice(place.start, place.end);
  }
  return [];
}

export function markPassage(main: CanvasElement[], place: Place, groupId: string) {
  for (const element of elementsAt(main, place)) {
    if (element.groupIds?.includes(groupId)) continue;
    element.groupIds = [...(element.groupIds ?? []), groupId];
  }
}

export function unmarkPassage(main: CanvasElement[], groupId: string): boolean {
  let marked = false;
  for (const elements of textLists(main)) {
    for (const element of elements) {
      if (!element.groupIds?.includes(groupId)) continue;
      marked = true;
      const kept = element.groupIds.filter((id) => id !== groupId);
      if (kept.length) element.groupIds = kept;
      else delete element.groupIds;
    }
  }
  return marked;
}

export function markedPassages(main: CanvasElement[]): Map<string, Passage> {
  const places = new Map<string, Place>();
  let list = -1;
  for (const elements of textLists(main)) {
    list++;
    elements.forEach(({ groupIds }, index) => {
      for (const groupId of groupIds ?? []) {
        const place = places.get(groupId);
        if (!place) places.set(groupId, { list, start: index, end: index + 1 });
        else if (place.list === list) place.end = index + 1;
      }
    });
  }
  const passages = new Map<string, Passage>();
  if (places.size === 0) return passages;
  const reading = readText(main);
  for (const [groupId, place] of places) {
    const passage = passageIn(reading, place);
    if (passage) passages.set(groupId, passage);
  }
  return passages;
}

function hasGroup(list: readonly CanvasElement[], drop: (groupId: string) => boolean): boolean {
  return list.some(
    (element) =>
      element.groupIds?.some(drop) === true ||
      (element.valueList !== undefined && hasGroup(element.valueList, drop)) ||
      element.trList?.some((row) => row.tdList.some((cell) => hasGroup(cell.value, drop))) === true,
  );
}

function listWithout(
  list: readonly CanvasElement[],
  drop: (groupId: string) => boolean,
): CanvasElement[] {
  return list.map((element) => {
    const { groupIds, ...next } = element as CanvasElement;
    const kept = groupIds?.filter((groupId) => !drop(groupId));
    if (kept?.length) next.groupIds = kept;
    if (element.valueList) next.valueList = listWithout(element.valueList, drop);
    if (element.trList) {
      next.trList = element.trList.map((row) => ({
        ...row,
        tdList: row.tdList.map((cell) => ({ ...cell, value: listWithout(cell.value, drop) })),
      }));
    }
    return next as CanvasElement;
  });
}

export function withoutGroups(
  document: CanvasDocument,
  drop: (groupId: string) => boolean,
): CanvasDocument {
  const parts = Object.entries(document.data).map(([part, content]) => {
    if (!Array.isArray(content) || !hasGroup(content, drop)) return [part, content];
    return [part, listWithout(content, drop)];
  });
  return { ...document, data: Object.fromEntries(parts) as CanvasData };
}
