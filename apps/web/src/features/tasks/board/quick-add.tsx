import { useLingui } from "@lingui/react/macro";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { TASK_TITLE_MAX } from "@/shared/tasks/schema";

export function QuickAdd({
  name,
  onCreate,
  onClose,
}: {
  name: string;
  onCreate: (title: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => fieldRef.current?.focus({ preventScroll: true }), []);
  useLayoutEffect(() => {
    const list = rootRef.current?.closest("[data-slot=scroll-area-viewport]");
    if (list) list.scrollTop = list.scrollHeight;
  }, [created]);
  const submit = async () => {
    const value = title.trim();
    if (!value || saving) return;
    setSaving(true);
    const succeeded = await onCreate(value);
    setSaving(false);
    if (succeeded) {
      setTitle("");
      setCreated((n) => n + 1);
    }
    fieldRef.current?.focus({ preventScroll: true });
  };
  return (
    <div ref={rootRef} className="grid gap-2" data-board-composer="">
      <Textarea
        ref={fieldRef}
        aria-label={t`Card title in ${name}`}
        dir="auto"
        rows={2}
        maxLength={TASK_TITLE_MAX}
        enterKeyHint="done"
        className="max-h-40 min-h-16 resize-none bg-raised"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void submit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }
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
          {t`Add card`}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="pointer-coarse:h-11"
          onClick={onClose}
        >
          {t`Cancel`}
        </Button>
      </div>
    </div>
  );
}
