import { useQueryClient } from "@tanstack/react-query";
import {
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  type ClipboardEvent,
  type FocusEvent,
  type KeyboardEvent,
} from "react";

import { useUpsertKpiCheckin } from "@/api/generated/endpoints/kpis/kpis";
import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import { readEntryNumber, readPaste } from "@/features/my-kpis/entry-number";
import {
  earlyTarget,
  isHeld,
  isUnsaved,
  reduceDrafts,
  sheetRows,
  type EntryAction,
  type EntryDraft,
  type EntryProblem,
  type EntryTarget,
} from "@/features/my-kpis/entry-state";
import {
  createEntryKeys,
  saveEntries,
  type EntryEvidence,
  type EntryToSave,
  type SavedEntry,
} from "@/features/my-kpis/save-entries";
import { invalidateAfterCheckins } from "@/features/objectives/checkins";
import { useFormat } from "@/shared/lib/format";

const ENTRY_INPUT = "input[data-entry-input]";
const STAYS_IN_PLACE = "[data-entry-anchor]";
const LIST_SCROLLER = "[data-list-scroll]";
const LIST_ROW_LINK = "[data-list-key]";
const READER_PANE = "[data-list-reader-pane]";

function entryInputs(root: Element | null): HTMLInputElement[] {
  return root ? [...root.querySelectorAll<HTMLInputElement>(ENTRY_INPUT)] : [];
}

function inputOf(root: Element | null, key: string) {
  return entryInputs(root).find((input) => input.dataset["entryInput"] === key);
}

function firstVisibleAnchor(root: Element | null, leaving: ReadonlySet<string>) {
  const view = root?.querySelector(LIST_SCROLLER)?.getBoundingClientRect();
  if (!root || !view) return undefined;
  return [...root.querySelectorAll<HTMLElement>(STAYS_IN_PLACE)].find((element) => {
    if (leaving.has(element.dataset["entryAnchor"] ?? "")) return false;
    const { top, bottom } = element.getBoundingClientRect();
    return bottom > view.top && top < view.bottom;
  });
}

export function readerIsBesideList(root: Element | null): boolean {
  const pane = root?.querySelector(READER_PANE);
  if (!pane || pane.getClientRects().length === 0) return false;
  return getComputedStyle(pane).position === "static";
}

export function useEntrySheet({
  due,
  others,
  onSaved,
  onNothingLeft,
  onFollow,
}: {
  due: readonly KpiWithObjective[];
  others: readonly KpiWithObjective[];
  onSaved: (saved: readonly SavedEntry[]) => void;
  onNothingLeft: () => void;
  onFollow: (target: EntryTarget) => boolean;
}) {
  const { locale } = useFormat();
  const queryClient = useQueryClient();
  const upsert = useUpsertKpiCheckin();
  const rootRef = useRef<HTMLDivElement>(null);
  const evidenceByKey = useRef(new Map<string, EntryEvidence>());
  const [keys] = useState(() => createEntryKeys());
  const [drafts, dispatch] = useReducer(reduceDrafts, {});
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [failedCount, setFailedCount] = useState(0);
  const [unplaced, setUnplaced] = useState(0);
  const settle = useRef<{
    anchor: HTMLElement | undefined;
    top: number;
    failedKey?: string;
    lacksEvidence?: boolean;
  } | null>(null);

  const focusNext = useRef<string | null>(null);
  const followed = useRef<string | null>(null);
  const [fillRequest, setFillRequest] = useState<{ key: string } | null>(null);
  const unmetFill = useRef<string | null>(null);

  const early = others.flatMap((item) => {
    const target = earlyTarget(item);
    return target ? [target] : [];
  });
  const earlyByKpi = new Map(early.map((target) => [target.kpi.id, target]));
  for (const { target } of Object.values(drafts)) {
    const listed = others.some((item) => item.kpi.id === target.kpi.id);
    if (listed && opened.has(target.key)) earlyByKpi.set(target.kpi.id, target);
  }
  const openEarly = [...earlyByKpi.values()].filter((target) => opened.has(target.key));
  const rows = sheetRows(due, drafts, new Set(openEarly.map((target) => target.key)));
  const targets = [...rows.map((row) => row.target), ...openEarly];
  const unsaved = Object.values(drafts).filter(isUnsaved);
  const typedCount = unsaved.filter(
    (draft) => draft.text.trim() !== "" && draft.problem?.kind !== "taken",
  ).length;

  useLayoutEffect(() => {
    const change = settle.current;
    if (!change || saving) return;
    settle.current = null;
    if (change.anchor?.isConnected) {
      change.anchor
        .closest(LIST_SCROLLER)
        ?.scrollBy({ top: change.anchor.getBoundingClientRect().top - change.top });
    }
    if (change.failedKey) {
      const failed = inputOf(rootRef.current, change.failedKey);
      const evidence = change.lacksEvidence
        ? failed
            ?.closest("[data-entry-anchor]")
            ?.querySelector<HTMLElement>('[data-slot="checkin-evidence"]')
        : null;
      (evidence?.querySelector<HTMLElement>("h3") ?? failed)?.focus({ preventScroll: true });
      evidence?.scrollIntoView({ block: "nearest" });
      failed?.scrollIntoView({ block: "nearest" });
    } else if (entryInputs(rootRef.current).length === 0) onNothingLeft();
    else if (document.activeElement === document.body)
      rootRef.current
        ?.querySelector<HTMLElement>("[data-entry-save]")
        ?.focus({ preventScroll: true });
  }, [saving, onNothingLeft]);

  useLayoutEffect(() => {
    const key = focusNext.current;
    if (key === null) return;
    focusNext.current = null;
    const root = rootRef.current;
    const openers = root ? [...root.querySelectorAll<HTMLElement>("[data-entry-open]")] : [];
    const opener = openers.find((element) => element.dataset["entryOpen"] === key);
    (inputOf(root, key) ?? opener ?? entryInputs(root)[0])?.focus();
  }, [opened, drafts]);

  useEffect(() => {
    if (unmetFill.current === null) return;
    const input = inputOf(rootRef.current, unmetFill.current);
    if (!input || input.closest("[inert]")) return;
    unmetFill.current = null;
    input.closest(STAYS_IN_PLACE)?.scrollIntoView({ block: "nearest" });
    input.scrollIntoView({ block: "nearest" });
    input.focus({ preventScroll: true });
  });

  const act = (action: EntryAction) => {
    if (action.type === "text") {
      setFailedCount(0);
      setUnplaced(0);
    }
    dispatch(action);
  };

  const checkBeforeSending = (draft: EntryDraft): EntryToSave | EntryProblem | "unreadable" => {
    const { target } = draft;
    const number = readEntryNumber(locale, draft.text, target.kpi.unit);
    if (number.kind === "empty") return { kind: "value_missing" };
    if (number.kind === "problem") return "unreadable";
    if (target.kpi.evidence_required && draft.evidenceCount === 0)
      return { kind: "evidence_missing" };
    return { target, value: number.value, note: draft.note.trim() || null };
  };

  const save = async () => {
    if (saving) return;
    const drafted = targets.flatMap(({ key }) => {
      const draft = drafts[key];
      return isUnsaved(draft) && draft.problem?.kind !== "taken" ? [draft] : [];
    });
    if (drafted.length === 0) {
      entryInputs(rootRef.current)
        .find((input) => input.value === "")
        ?.focus();
      return;
    }
    const entries: EntryToSave[] = [];
    const heldBack: string[] = [];
    const lacksEvidence = new Set<string>();
    for (const draft of drafted) {
      const checked = checkBeforeSending(draft);
      if (checked === "unreadable") {
        heldBack.push(draft.target.key);
        dispatch({ type: "left", key: draft.target.key });
      } else if ("kind" in checked) {
        heldBack.push(draft.target.key);
        if (checked.kind === "evidence_missing") lacksEvidence.add(draft.target.key);
        dispatch({ type: "problem", target: draft.target, problem: checked });
      } else entries.push(checked);
    }
    setSaving(true);
    setFailedCount(0);
    dispatch({ type: "phase", keys: entries.map((e) => e.target.key), phase: "saving" });
    const { saved, failed } = await saveEntries({
      entries,
      evidenceOf: (key) => evidenceByKey.current.get(key),
      keys,
      send: (target, data, idempotencyKey) =>
        upsert.mutateAsync({
          kpiId: target.kpi.id,
          data,
          headers: { "Idempotency-Key": idempotencyKey },
        }),
      onSettled: (target, problem) => {
        if (problem?.kind === "evidence_missing") lacksEvidence.add(target.key);
        dispatch(
          problem
            ? { type: "problem", target, problem }
            : { type: "phase", keys: [target.key], phase: "saved" },
        );
      },
    });
    const savedKeys = saved.map(({ target }) => target.key);
    const anchor = firstVisibleAnchor(rootRef.current, new Set(savedKeys));
    const top = anchor?.getBoundingClientRect().top ?? 0;
    const changed = entries.length > 0 ? entries.map((entry) => entry.target.kpi) : [];
    await invalidateAfterCheckins(queryClient, changed).catch(() => undefined);
    const failedKeys = new Set([...heldBack, ...failed.map((target) => target.key)]);
    const failedKey = targets.find((target) => failedKeys.has(target.key))?.key;
    settle.current = {
      anchor,
      top,
      ...(failedKey ? { failedKey, lacksEvidence: lacksEvidence.has(failedKey) } : {}),
    };
    dispatch({ type: "drop", keys: savedKeys });
    setOpened((prev) => new Set([...prev].filter((key) => !savedKeys.includes(key))));
    setFailedCount(failedKeys.size);
    setSaving(false);
    if (saved.length > 0) onSaved(saved);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const input = (event.target as Element).closest<HTMLInputElement>(ENTRY_INPUT);
    if (!input || event.nativeEvent.isComposing) return;
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void save();
      return;
    }
    if (event.altKey || event.shiftKey || event.metaKey || event.ctrlKey) return;
    if (event.key === "Escape") {
      const target = targets.find(({ key }) => key === input.dataset["entryInput"]);
      if (!target || input.readOnly || input.value === "") return;
      event.preventDefault();
      event.stopPropagation();
      act({ type: "text", target, text: "" });
      return;
    }
    const step = { Enter: 1, ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const inputs = entryInputs(rootRef.current);
    const next = inputs[inputs.indexOf(input) + step];
    if (next) {
      next.focus();
      next.select();
    } else if (event.key === "Enter") {
      rootRef.current
        ?.querySelector<HTMLElement>("[data-entry-save]")
        ?.focus({ preventScroll: true });
    }
  };

  const onPaste = (event: ClipboardEvent<HTMLDivElement>) => {
    const input = (event.target as Element).closest<HTMLInputElement>(ENTRY_INPUT);
    if (!input || input.readOnly) return;
    const pasted = readPaste(event.clipboardData.getData("text/plain"));
    if (pasted.kind === "single") return;
    event.preventDefault();
    const byKey = new Map(targets.map((target) => [target.key, target]));
    if (pasted.kind === "columns") {
      const target = byKey.get(input.dataset["entryInput"] ?? "");
      if (target) dispatch({ type: "problem", target, problem: { kind: "several_columns" } });
      return;
    }
    const pastedInto = input.dataset["entryInput"] ?? "";
    const sameGroup = opened.has(pastedInto);
    const inputs = entryInputs(rootRef.current).filter(
      (el) => !el.readOnly && opened.has(el.dataset["entryInput"] ?? "") === sameGroup,
    );
    const below = inputs.slice(inputs.indexOf(input));
    let last = input;
    pasted.cells.slice(0, below.length).forEach((text, i) => {
      const cell = below[i];
      const target = byKey.get(cell?.dataset["entryInput"] ?? "");
      if (!cell || !target || text === "") return;
      act({ type: "text", target, text });
      dispatch({ type: "left", key: target.key });
      last = cell;
    });
    setUnplaced(pasted.cells.slice(below.length).filter((text) => text !== "").length);
    last.focus();
  };

  const onFocus = (event: FocusEvent<HTMLDivElement>) => {
    const input = (event.target as Element).closest<HTMLInputElement>(ENTRY_INPUT);
    const target = targets.find(({ key }) => key === input?.dataset["entryInput"]);
    if (!target || !readerIsBesideList(rootRef.current)) return;
    followed.current = onFollow(target) ? target.key : null;
  };

  const keepEntryFocus = () => {
    const key = followed.current;
    followed.current = null;
    if (key === null || !document.activeElement?.closest(LIST_ROW_LINK)) return;
    inputOf(rootRef.current, key)?.focus({ preventScroll: true });
  };

  return {
    rootRef,
    keepEntryFocus,
    fillRequest,
    fillIn: (key: string) => {
      unmetFill.current = key;
      setFillRequest({ key });
    },
    findInput: (key: string) => inputOf(rootRef.current, key) ?? null,
    leavesForReader: (key: string, next: Element | null) =>
      followed.current === key && next?.closest(LIST_ROW_LINK) != null,
    rows,
    earlyOf: (kpiId: string) => earlyByKpi.get(kpiId),
    isOpen: (key: string) => opened.has(key),
    openEarly: (key: string) => {
      focusNext.current = key;
      setOpened((prev) => new Set([...prev, key]));
    },
    closeEarly: (key: string) => {
      focusNext.current = key;
      setOpened((prev) => new Set([...prev].filter((other) => other !== key)));
      dispatch({ type: "drop", keys: [key] });
    },
    draftOf: (key: string) => drafts[key],
    act,
    setEvidence: (key: string, evidence: EntryEvidence | null) => {
      if (evidence) evidenceByKey.current.set(key, evidence);
      else evidenceByKey.current.delete(key);
    },
    discard: () => {
      evidenceByKey.current.clear();
      dispatch({ type: "drop", keys: Object.keys(drafts) });
      setOpened(new Set());
      setFailedCount(0);
      setUnplaced(0);
    },
    hasInputs: targets.length > 0,
    typedCount,
    failedCount,
    unplaced,
    dirty: Object.values(drafts).some((draft) => isHeld(draft) && draft.phase !== "saved"),
    saving,
    save: () => void save(),
    containerProps: { ref: rootRef, onKeyDown, onPaste, onFocus },
  };
}

export type EntrySheet = ReturnType<typeof useEntrySheet>;
