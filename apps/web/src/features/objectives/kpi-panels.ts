import { useNavigate, useRouter, useSearch } from "@tanstack/react-router";
import { useState } from "react";

import { useCheckinOverlay } from "@/features/objectives/checkins";
import { skipNextDiscardGuard, useOverlayParam } from "@/shared/overlays/use-overlay-param";

export type ActualMode = "new" | "edit";
type CloseOptions = { force?: boolean };

export interface KpiPanels {
  actual: {
    mode: ActualMode | undefined;
    period: string | undefined;
    open: (mode: ActualMode, period?: string) => void;
    close: (options?: CloseOptions) => void;
  };
  task: { isOpen: boolean; open: () => void; close: (options?: CloseOptions) => void };
  activity: { isOpen: boolean; open: () => void; close: () => void };
}

const actualModeOf = (value: unknown): ActualMode | undefined =>
  value === "new" || value === "edit" ? value : undefined;

function useParamPanels(): Pick<KpiPanels, "task" | "activity"> {
  const task = useOverlayParam("task");
  const activity = useOverlayParam("activity");
  return {
    task: { isOpen: task.value === "new", open: () => task.open("new"), close: task.close },
    activity: {
      isOpen: activity.value === "open",
      open: () => activity.open("open"),
      close: () => activity.close(),
    },
  };
}

export function useKpiPagePanels(): KpiPanels {
  const checkin = useCheckinOverlay();
  return {
    actual: {
      mode: actualModeOf(checkin.checkin),
      period: checkin.period,
      open: (mode, period) => checkin.open({ checkin: mode, ...(period ? { period } : {}) }),
      close: checkin.close,
    },
    ...useParamPanels(),
  };
}

type RecordSearch = { record?: string | undefined; period?: string | undefined };
const recordOverlay = "record";

export function useKpiReaderPanels(): KpiPanels {
  const search = useSearch({ strict: false }) as RecordSearch;
  const navigate = useNavigate();
  const router = useRouter();
  const update = (patch: RecordSearch) =>
    ((prev: RecordSearch) => ({ ...prev, ...patch })) as never;
  return {
    actual: {
      mode: actualModeOf(search.record),
      period: search.period,
      open: (mode, period) =>
        void navigate({
          to: ".",
          search: update({ record: mode, period }),
          state: (prev) => ({ ...prev, palemoOverlay: recordOverlay }),
          resetScroll: false,
        }),
      close: (options) => {
        if (options?.force) skipNextDiscardGuard();
        const { state } = router.state.location;
        if (state.palemoOverlay === recordOverlay && window.history.length > 1) {
          router.history.back();
          return;
        }
        void navigate({
          to: ".",
          search: update({ record: undefined, period: undefined }),
          replace: true,
          resetScroll: false,
        });
      },
    },
    ...useParamPanels(),
  };
}

export function useKpiSheetPanels(): KpiPanels {
  const [actual, setActual] = useState<{ mode: ActualMode; period?: string | undefined } | null>(
    null,
  );
  const [open, setOpen] = useState<"task" | "activity" | null>(null);
  const close = () => setOpen(null);
  return {
    actual: {
      mode: actual?.mode,
      period: actual?.period,
      open: (mode, period) => setActual({ mode, period }),
      close: (options) => {
        if (options?.force) skipNextDiscardGuard();
        setActual(null);
      },
    },
    task: { isOpen: open === "task", open: () => setOpen("task"), close },
    activity: { isOpen: open === "activity", open: () => setOpen("activity"), close },
  };
}
