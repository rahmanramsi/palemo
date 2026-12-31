import { useRouter, type NavigateOptions } from "@tanstack/react-router";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  type RefObject,
} from "react";

import { claimNavigationFocus } from "@/app/shell/navigation-focus";
import { findFocusTarget, findRow, keyAreaOf, rowKeyOf } from "@/shared/list-reader/dom";
import {
  currentIndex,
  openedFromList,
  selectedAutomatically,
  steppedInReader,
} from "@/shared/list-reader/history-state";
import {
  noteLeftReader,
  recallList,
  rememberList,
  takeLeftReader,
  takeWantedFocus,
  wantFocus,
} from "@/shared/list-reader/list-memory";
import {
  focusAfterChange,
  keyCommand,
  revealOffset,
  stepKey,
  stepsBackToList,
  type StepDelta,
} from "@/shared/list-reader/model";
import type { FocusTarget, RowLink } from "@/shared/list-reader/types";

const commitAfterRepeatMs = 120;

export function revealRow(root: Element | null, key: string): void {
  const row = findRow(root, key);
  const view = row?.closest("[data-list-scroll]");
  if (!row || !view) return;
  view.scrollTop += revealOffset(view.getBoundingClientRect(), row.getBoundingClientRect());
}

export interface ListNavigationInput {
  rootRef: RefObject<HTMLElement | null>;
  name: string;
  scrollName: string;
  keys: readonly string[];
  linkOf: (key: string) => RowLink | null;
  selectedKey: string | null;
  lastIndex: number;
  single: boolean;
  closeTo: RowLink;
}

export function useListNavigation({
  rootRef,
  name,
  scrollName,
  keys,
  linkOf,
  selectedKey,
  lastIndex,
  single,
  closeTo,
}: ListNavigationInput) {
  const router = useRouter();
  const open = selectedKey !== null;
  const pending = useRef<{ key: string; timer: number } | null>(null);
  const releaseFocus = useRef<(() => void) | null>(null);
  const focusFinder = useRef<(() => HTMLElement | null) | null>(null);
  const lastDelta = useRef<StepDelta>(1);

  const dropPending = useCallback(() => {
    if (pending.current) window.clearTimeout(pending.current.timer);
    pending.current = null;
  }, []);

  const select = (key: string, focus: FocusTarget | null) => {
    const link = linkOf(key);
    if (!link || key === selectedKey) return;
    if (focus) wantFocus(key, focus);
    void router.navigate({
      ...link,
      replace: open,
      resetScroll: false,
      state: open ? steppedInReader : openedFromList,
    } as NavigateOptions);
  };

  const latestSelect = useRef(select);
  useEffect(() => {
    latestSelect.current = select;
  });

  const selectQuietly = (key: string) => {
    const link = linkOf(key);
    if (!link) return;
    void router.navigate({
      ...link,
      replace: true,
      resetScroll: false,
      state: selectedAutomatically,
    } as NavigateOptions);
  };

  const close = () => {
    const { state } = router.state.location;
    const steps = stepsBackToList(currentIndex(state), state.palemoListReader);
    if (steps > 0) {
      router.history.go(-steps);
      return;
    }
    void router.navigate({ ...closeTo, replace: true, resetScroll: false } as NavigateOptions);
  };

  const step = (delta: StepDelta) => {
    lastDelta.current = delta;
    const key = stepKey(keys, selectedKey, lastIndex, delta);
    if (key) select(key, delta > 0 ? "next" : "previous");
  };

  const moveByKey = (event: KeyboardEvent, delta: StepDelta) => {
    const root = rootRef.current;
    const from = rowKeyOf(event.target) ?? pending.current?.key ?? selectedKey;
    const key = stepKey(keys, from, lastIndex, delta);
    if (!key) return;
    lastDelta.current = delta;
    dropPending();
    if (single && open) {
      if (!event.repeat) select(key, "reader");
      return;
    }
    findRow(root, key)?.focus({ preventScroll: true });
    revealRow(root, key);
    if (single) return;
    if (!event.repeat) {
      select(key, "row");
      return;
    }
    const timer = window.setTimeout(() => {
      pending.current = null;
      latestSelect.current(key, "row");
    }, commitAfterRepeatMs);
    pending.current = { key, timer };
  };

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const root = rootRef.current;
    if (!root || event.defaultPrevented || event.isComposing) return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const area = keyAreaOf(event.target, root);
    const command = area && keyCommand({ key: event.key, area, single, open });
    if (!command) return;
    event.preventDefault();
    if (command === "close") close();
    else if (command === "leave-reader") {
      if (selectedKey !== null) findRow(root, selectedKey)?.focus({ preventScroll: true });
    } else moveByKey(event, command === "next" ? 1 : -1);
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    document.addEventListener("keydown", listener);
    return () => {
      document.removeEventListener("keydown", listener);
      dropPending();
    };
  }, [dropPending]);

  const shownKey = useRef<string | null | undefined>(undefined);
  const settleFocus = useEffectEvent(() => {
    const root = rootRef.current;
    const firstRender = shownKey.current === undefined;
    if (!root || shownKey.current === selectedKey) return;
    const previousKey = firstRender
      ? takeLeftReader(name, performance.now())
      : (shownKey.current ?? null);
    shownKey.current = selectedKey;
    const wanted = takeWantedFocus(selectedKey);
    const next = focusAfterChange({
      wanted,
      single,
      previousKey,
      selectedKey,
      focusInList: Boolean(document.activeElement?.closest("[data-list-scroll]")),
    });
    if (!next) return;
    const find = () =>
      pending.current
        ? findRow(rootRef.current, pending.current.key)
        : findFocusTarget(rootRef.current, next.target, next.key);
    if (!firstRender || wanted || previousKey) find()?.focus({ preventScroll: true });
    focusFinder.current = find;
    releaseFocus.current?.();
    releaseFocus.current = claimNavigationFocus(find);
  });
  useLayoutEffect(() => settleFocus(), [selectedKey]);

  const noteLeft = useEffectEvent(() => {
    if (single && selectedKey !== null) noteLeftReader(name, selectedKey, performance.now());
  });
  useLayoutEffect(() => {
    if (focusFinder.current) releaseFocus.current = claimNavigationFocus(focusFinder.current);
    return () => {
      noteLeft();
      releaseFocus.current?.();
    };
  }, []);

  const hasRow = selectedKey !== null && keys.includes(selectedKey);
  useLayoutEffect(() => {
    if (selectedKey !== null && !hasRow) return;
    if (recallList(scrollName).revealed === selectedKey) return;
    rememberList(scrollName, { revealed: selectedKey });
    if (selectedKey !== null) revealRow(rootRef.current, selectedKey);
  }, [rootRef, scrollName, selectedKey, hasRow]);

  return { step, close, selectQuietly, lastDelta };
}
