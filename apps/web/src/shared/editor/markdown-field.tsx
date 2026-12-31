import { useEffectEvent, useLayoutEffect, useRef, useState } from "react";

import { blockSetFor } from "@/shared/editor/block-set";
import type { EchoGuard } from "@/shared/editor/echo-guard";
import type { FileHandler } from "@/shared/editor/files";
import { MarkdownTextarea } from "@/shared/editor/markdown-textarea";
import type { MentionSource } from "@/shared/editor/mention";
import { RichEditor, type EditorActions } from "@/shared/editor/rich-editor";
import type { BlockSet } from "@/shared/editor/schema";
import type { EditorStart } from "@/shared/editor/start-editing";
import type { TextboxAttributes } from "@/shared/editor/textbox-attributes";

type Session = {
  id: number;
  source: string;
  nodes: BlockSet | null;
  start: EditorStart | null;
};

export default function MarkdownField({
  variant,
  value,
  guard,
  start,
  slot,
  attributes,
  placeholder,
  disabled,
  readOnly,
  textClassName,
  scrollClassName,
  mentions,
  onFiles,
  onChange,
}: {
  variant: BlockSet;
  value: string;
  guard: EchoGuard;
  start: EditorStart | null;
  slot: HTMLElement | null;
  attributes: TextboxAttributes;
  placeholder: string;
  disabled: boolean;
  readOnly: boolean;
  textClassName: string;
  scrollClassName: string;
  mentions: MentionSource | undefined;
  onFiles: FileHandler | undefined;
  onChange: (value: string) => void;
}) {
  const withMentions = mentions !== undefined;
  const boxRef = useRef<HTMLDivElement>(null);
  const actions = useRef<EditorActions>(null);
  const [session, setSession] = useState<Session>(() => {
    const source = guard.current();
    return { id: 0, source, nodes: blockSetFor(source, variant, withMentions), start };
  });

  const receive = useEffectEvent((next: string) => {
    if (!guard.replaces(next)) return;
    const nodes = blockSetFor(next, variant, withMentions);
    if (nodes !== null && nodes === session.nodes && actions.current?.replaceWith(next)) return;
    const focused = boxRef.current?.contains(document.activeElement) === true;
    setSession({ id: session.id + 1, source: next, nodes, start: focused ? "end" : null });
  });
  useLayoutEffect(() => receive(value), [value]);

  return (
    <div ref={boxRef} className="min-h-0 min-w-0 flex-1">
      {session.nodes === null ? (
        <MarkdownTextarea
          key={session.id}
          value={value}
          people={mentions?.people}
          attributes={attributes}
          placeholder={placeholder}
          disabled={disabled}
          readOnly={readOnly}
          focused={session.start !== null}
          className={textClassName}
          onChange={onChange}
          onFiles={onFiles}
        />
      ) : (
        <RichEditor
          key={session.id}
          ref={actions}
          tools={variant}
          nodes={session.nodes}
          blocksBesideText={false}
          locked={disabled || readOnly}
          source={session.source}
          start={session.start}
          slot={slot}
          attributes={attributes}
          placeholder={placeholder}
          className="h-full"
          textClassName={textClassName}
          scrollClassName={scrollClassName}
          mentions={mentions}
          onFiles={onFiles}
          onChange={(read, isBlank) => onChange(isBlank() ? "" : read())}
        />
      )}
    </div>
  );
}
