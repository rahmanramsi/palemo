import { useLingui } from "@lingui/react/macro";
import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from "react";

import { Textarea } from "@/components/ui/textarea";
import { takeFiles, type FileHandler } from "@/shared/editor/files";
import type { EditorActions } from "@/shared/editor/rich-editor";

export function PlainEditor({
  ref,
  locked,
  source,
  readTyped,
  onChange,
  onFiles,
}: {
  ref: Ref<EditorActions>;
  locked: boolean;
  source: string;
  readTyped: () => string;
  onChange: (read: () => string) => void;
  onFiles: FileHandler | undefined;
}) {
  const { t } = useLingui();
  const [text, setText] = useState(source);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => fieldRef.current?.focus({ preventScroll: true }), []);
  const addTyped = useEffectEvent(() => {
    const typed = readTyped();
    if (typed === "") return;
    setText(source + typed);
    onChange(() => source + typed);
  });
  useEffect(() => void Promise.resolve().then(() => addTyped()), []);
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
      onPaste={(event) => takeFiles(event, event.clipboardData, "paste", onFiles)}
      onDrop={(event) => takeFiles(event, event.dataTransfer, "drop", onFiles)}
      className="font-mono text-sm/6"
      data-description-plain=""
    />
  );
}
