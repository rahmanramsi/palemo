import type { TextBase } from "@/features/tasks/edit-model";

export type AutosaveStatus =
  "idle" | "pending" | "saving" | "saved" | "error" | "conflict" | "too_long";

export type AutosaveState = {
  status: AutosaveStatus;
  error: unknown;
  theirs: TextBase | null;
  length: number;
};

export type SaveOutcome = { kind: "saved"; version: number } | { kind: "ask"; base: TextBase };

export type Autosave = {
  get: () => AutosaveState;
  subscribe: (listener: () => void) => () => void;
  base: () => TextBase;
  change: (read: () => string) => void;
  flush: () => Promise<boolean>;
  isUnsaved: () => boolean;
  keepMine: () => Promise<boolean>;
  takeTheirs: () => string;
  rebase: (latest: TextBase) => "ignored" | "adopted" | "replaced";
  dispose: () => void;
};

export function createAutosave({
  base: initial,
  save,
  delayMs,
  maxLength,
}: {
  base: TextBase;
  save: (base: TextBase, text: string) => Promise<SaveOutcome>;
  delayMs: number;
  maxLength: number;
}): Autosave {
  let base = initial;
  let read: (() => string) | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight: Promise<void> | null = null;
  let disposed = false;
  let state: AutosaveState = {
    status: "idle",
    error: null,
    theirs: null,
    length: [...initial.text].length,
  };
  const listeners = new Set<() => void>();

  const update = (next: Partial<AutosaveState>) => {
    state = { ...state, ...next };
    listeners.forEach((listener) => listener());
  };
  const stopTimer = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const startTimer = () => {
    stopTimer();
    timer = setTimeout(() => void settle(), delayMs);
  };

  const send = async () => {
    if (!read || state.status === "conflict") return;
    const reading = read;
    const text = reading().trim();
    const length = [...text].length;
    if (text === base.text) {
      read = null;
      update({ status: state.status === "pending" ? "idle" : "saved", error: null, length });
      return;
    }
    if (length > maxLength) return update({ status: "too_long", error: null, length });
    update({ status: "saving", error: null, length });
    try {
      const outcome = await save(base, text);
      if (outcome.kind === "ask") return update({ status: "conflict", theirs: outcome.base });
      base = { version: outcome.version, text };
      if (read === reading) {
        read = null;
        update({ status: "saved" });
      } else {
        update({ status: "pending" });
      }
    } catch (error) {
      update({ status: "error", error });
    }
  };

  const settle = (): Promise<void> => {
    stopTimer();
    inFlight ??= send().finally(() => {
      inFlight = null;
      if (state.status === "pending" && timer === undefined && !disposed) startTimer();
    });
    return inFlight;
  };

  const flush = async (): Promise<boolean> => {
    if (inFlight) await inFlight;
    while (read) {
      await settle();
      if (state.status !== "pending") break;
    }
    return read === null;
  };

  return {
    get: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    base: () => base,
    change: (next) => {
      read = next;
      if (state.status === "conflict") return;
      if (!inFlight && state.status !== "pending") update({ status: "pending" });
      if (!inFlight) startTimer();
    },
    flush,
    isUnsaved: () => read !== null || inFlight !== null,
    keepMine: () => {
      if (state.theirs) base = state.theirs;
      update({ status: "pending", theirs: null });
      return flush();
    },
    takeTheirs: () => {
      if (state.theirs) base = state.theirs;
      read = null;
      stopTimer();
      update({
        status: "idle",
        error: null,
        theirs: null,
        length: [...base.text].length,
      });
      return base.text;
    },
    rebase: (latest) => {
      if (inFlight || latest.version <= base.version || state.status === "conflict") {
        return "ignored";
      }
      if (latest.text === base.text) {
        base = latest;
        return "adopted";
      }
      if (read) {
        stopTimer();
        update({ status: "conflict", theirs: latest });
        return "ignored";
      }
      base = latest;
      update({ status: "idle", length: [...latest.text].length });
      return "replaced";
    },
    dispose: () => {
      disposed = true;
      stopTimer();
    },
  };
}
