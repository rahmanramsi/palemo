import { useLingui } from "@lingui/react/macro";
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { AddDraftStore } from "@/features/tasks/calendar/add-draft";
import { asStyle } from "@/features/tasks/calendar/calendar-bar";
import { columnSpan } from "@/features/tasks/calendar/calendar-layout";
import { TASK_TITLE_MAX } from "@/shared/tasks/schema";

const LAST_LEFT_COLUMN = 3;

export function DayAdd({
  day,
  column,
  lane,
  asked,
  draft,
  onCreate,
  onClose,
}: {
  day: string;
  column: number;
  lane: number;
  asked: object;
  draft: AddDraftStore;
  onCreate: (title: string) => Promise<boolean>;
  onClose: (back: boolean) => void;
}) {
  const { t } = useLingui();
  const { title, saving } = useSyncExternalStore(draft.subscribe, draft.read);
  const rootRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    if (!draft.takeFocus()) return;
    fieldRef.current?.focus({ preventScroll: true });
    rootRef.current?.scrollIntoView({ block: "nearest" });
  }, [asked, draft]);
  const submit = async () => {
    await draft.save(onCreate);
    fieldRef.current?.focus({ preventScroll: true });
  };
  const { left, width } = columnSpan(column, column);
  const side = column <= LAST_LEFT_COLUMN ? { left } : { right: `calc(100% - ${left} - ${width})` };
  return (
    <div
      ref={rootRef}
      className="cal-form"
      data-day-add=""
      style={asStyle({ ...side, minWidth: width, "--at": lane })}
      onBlur={(e) => {
        if (title.trim() || saving || e.currentTarget.contains(e.relatedTarget)) return;
        if (document.hasFocus()) onClose(false);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        onClose(true);
      }}
    >
      <Textarea
        ref={fieldRef}
        rows={1}
        dir="auto"
        maxLength={TASK_TITLE_MAX}
        enterKeyHint="done"
        aria-label={t`Task title, ${day}`}
        className="max-h-24 min-h-9 resize-none bg-card py-1.5"
        value={title}
        readOnly={saving}
        onChange={(e) => draft.write(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          void submit();
        }}
      />
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          className="pointer-coarse:h-11"
          disabled={title.trim() === ""}
          aria-busy={saving || undefined}
          onClick={() => void submit()}
        >
          {t`Create task`}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="pointer-coarse:h-11"
          onClick={() => onClose(true)}
        >
          {t`Cancel`}
        </Button>
      </div>
    </div>
  );
}
