import { useLingui } from "@lingui/react/macro";
import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";

import { Textarea } from "@/components/ui/textarea";
import type { EditorActions } from "@/features/tasks/description/rich-editor";

export function PlainEditor({
  ref,
  locked,
  source,
  onChange,
}: {
  ref: Ref<EditorActions>;
  locked: boolean;
  source: string;
  onChange: (read: () => string) => void;
}) {
  const { t } = useLingui();
  const [text, setText] = useState(source);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => fieldRef.current?.focus({ preventScroll: true }), []);
  useImperativeHandle(ref, () => ({
    replaceWith: (next) => {
      setText(next);
      return true;
    },
    openToggles: () => [],
  }));
  return (
    <Textarea
      ref={fieldRef}
      size="md"
      aria-label={t`Description (Markdown)`}
      readOnly={locked}
      value={text}
      onChange={(event) => {
        const next = event.target.value;
        setText(next);
        onChange(() => next);
      }}
      className="font-mono text-sm/6"
      data-description-plain=""
    />
  );
}
