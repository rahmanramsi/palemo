import { useLingui } from "@lingui/react/macro";
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AddDraftStore } from "@/features/tasks/calendar/add-draft";
import { TASK_TITLE_MAX } from "@/shared/tasks/schema";

export function TimelineAdd({
  place,
  width,
  asked,
  draft,
  onCreate,
  onClose,
}: {
  place: string;
  width: number;
  asked: object;
  draft: AddDraftStore;
  onCreate: (title: string) => Promise<boolean>;
  onClose: (back: boolean) => void;
}) {
  const { t } = useLingui();
  const { title, saving } = useSyncExternalStore(draft.subscribe, draft.read);
  const fieldRef = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (draft.takeFocus()) fieldRef.current?.focus({ preventScroll: true });
  }, [asked, draft]);
  return (
    <form
      className="tl-form"
      data-timeline-add=""
      style={{ width }}
      onSubmit={(e) => {
        e.preventDefault();
        void draft.save(onCreate);
      }}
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
      <Input
        ref={fieldRef}
        dir="auto"
        maxLength={TASK_TITLE_MAX}
        enterKeyHint="done"
        autoComplete="off"
        placeholder={t`Task title`}
        aria-label={t`Task title, ${place}`}
        className="min-w-0 flex-1 bg-card"
        value={title}
        readOnly={saving}
        onChange={(e) => draft.write(e.target.value)}
      />
      <Button type="submit" disabled={title.trim() === ""} aria-busy={saving || undefined}>
        {t`Create`}
      </Button>
    </form>
  );
}
