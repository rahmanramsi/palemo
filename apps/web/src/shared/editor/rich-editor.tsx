import "@/shared/editor/rich-editor.css";

import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { Editor } from "@tiptap/core";
import { Placeholder } from "@tiptap/extensions";
import { Selection } from "@tiptap/pm/state";
import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from "react";

import { BlockHandle } from "@/shared/editor/block-handle";
import { blockShortcuts } from "@/shared/editor/block-shortcuts";
import { calloutView } from "@/shared/editor/callout-view";
import { clipboardProps } from "@/shared/editor/clipboard";
import { composeMarkdown } from "@/shared/editor/compose-markdown";
import { isBlankDoc, replaceDoc } from "@/shared/editor/doc-content";
import { FormatToolbar } from "@/shared/editor/format-toolbar";
import { openMarkdown, type OpenedMarkdown } from "@/shared/editor/from-markdown";
import type { FileHandler } from "@/shared/editor/files";
import { matchingGroups, type InsertGroup, type InsertItem } from "@/shared/editor/insert-items";
import type { MentionSource } from "@/shared/editor/mention";
import { EditorPopups } from "@/shared/editor/editor-popups";
import { mentionLabel, type MentionPerson } from "@/shared/editor/mention-tokens";
import { createPopupElement, createPopupStore } from "@/shared/editor/popup-list";
import {
  compactExtensions,
  editorExtensions,
  mentionExtension,
  type BlockSet,
} from "@/shared/editor/schema";
import { slashCommand } from "@/shared/editor/slash-command";
import { placeCaret, type EditorStart } from "@/shared/editor/start-editing";
import { applyAttributes, type TextboxAttributes } from "@/shared/editor/textbox-attributes";
import { CalloutLabel } from "@/shared/lib/callout-label";
import { calloutKinds } from "@/shared/lib/markdown-blocks";
import { markdownClass } from "@/shared/lib/markdown-classes";
import { cn } from "@/shared/lib/utils";
import { useMediaQuery } from "@/shared/overlays/use-media-query";

export type ReadChange = (read: () => string, isBlank: () => boolean) => void;
export type EditorActions = {
  replaceWith: (source: string) => boolean;
  openToggles: () => boolean[];
};

const toggleSelector = "[data-type='details']";

const noToggles: readonly boolean[] = [];

export function RichEditor({
  ref,
  tools,
  nodes,
  locked,
  source,
  start,
  readTyped,
  height,
  openToggles = noToggles,
  slot,
  blocksBesideText,
  attributes,
  placeholder,
  placeholderOnEveryLine = false,
  className,
  textClassName,
  scrollClassName,
  mentions,
  onFiles,
  onChange,
  onMenuOpenChange,
}: {
  ref: Ref<EditorActions>;
  tools: BlockSet;
  nodes: BlockSet;
  locked: boolean;
  source: string;
  start: EditorStart | null;
  readTyped?: () => string;
  height?: number;
  openToggles?: readonly boolean[];
  slot: HTMLElement | null;
  blocksBesideText: boolean;
  attributes: TextboxAttributes;
  placeholder: string;
  placeholderOnEveryLine?: boolean;
  className?: string;
  textClassName: string;
  scrollClassName?: string;
  mentions?: MentionSource | undefined;
  onFiles?: FileHandler | undefined;
  onChange: ReadChange;
  onMenuOpenChange?: (open: boolean) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const containerRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const openedRef = useRef<OpenedMarkdown | null>(null);
  const beforeRemount = useRef<{ doc: unknown; selection: unknown } | null>(null);
  const [slashStore] = useState(createPopupStore<InsertGroup, InsertItem>);
  const [mentionStore] = useState(createPopupStore<MentionPerson, MentionPerson>);
  const [slashElement] = useState(createPopupElement);
  const [mentionElement] = useState(createPopupElement);
  const latest = useRef({ mentions, onFiles, onChange });
  const names = useRef(new Map<string, string>());
  useLayoutEffect(() => {
    latest.current = { mentions, onFiles, onChange };
    for (const { id, name } of mentions?.people ?? []) names.current.set(id.toLowerCase(), name);
    hostRef.current?.querySelectorAll<HTMLElement>("[data-mention]").forEach((element) => {
      const name = names.current.get(element.dataset["mention"] ?? "");
      if (name !== undefined && element.textContent !== mentionLabel(name)) {
        element.textContent = mentionLabel(name);
      }
    });
  }, [mentions, onFiles, onChange]);
  const [ready, setReady] = useState<{
    editor: Editor;
    container: HTMLElement;
  } | null>(null);
  const hasMouse = useMediaQuery("(pointer: fine)");

  const blockExtensions = () =>
    nodes === "compact"
      ? compactExtensions()
      : editorExtensions(
          { taskCheckbox: t`Checklist item`, openToggle: t`Expand`, closeToggle: t`Collapse` },
          {
            callout: calloutView((kind) => labelsRef.current?.children[calloutKinds.indexOf(kind)]),
          },
        );

  const create = useEffectEvent((host: HTMLElement, container: HTMLElement) => {
    const editor: Editor = new Editor({
      element: host,
      injectCSS: false,
      editable: !locked,
      extensions: [
        ...blockExtensions(),
        Placeholder.configure({ placeholder: () => placeholder, showOnlyCurrent: false }),
        ...(tools === "full"
          ? [
              blockShortcuts,
              slashCommand({
                store: slashStore,
                element: slashElement,
                container,
                find: (query) => matchingGroups(query, (message) => i18n._(message)),
              }),
            ]
          : []),
        ...(mentions
          ? [
              mentionExtension({
                nameOf: (id) => names.current.get(id),
                unknownName: t`Unknown person`,
                suggest: {
                  store: mentionStore,
                  element: mentionElement,
                  container,
                  search: async (query, signal) =>
                    (await latest.current.mentions?.search(query, signal)) ?? [],
                  onPick: (person) => {
                    names.current.set(person.id.toLowerCase(), person.name);
                    latest.current.mentions?.onPick?.(person);
                  },
                },
              }),
            ]
          : []),
      ],
      editorProps: {
        attributes: {
          class: cn(markdownClass.root, "max-w-none", textClassName),
          role: "textbox",
          "aria-multiline": "true",
        },
        ...clipboardProps(() => latest.current.onFiles),
      },
      onCreate: ({ editor: created }) => setReady({ editor: created, container }),
      onUpdate: ({ editor: changed }) => {
        const { doc } = changed.state;
        latest.current.onChange(
          () => (openedRef.current ? composeMarkdown(openedRef.current, doc) : source),
          () => isBlankDoc(doc),
        );
      },
    });
    applyAttributes(editor.view.dom, attributes);
    const opened = openMarkdown(editor.schema, source);
    openedRef.current = opened;
    if (opened) {
      const tr = editor.state.tr
        .replaceWith(0, editor.state.doc.content.size, opened.doc.content)
        .setMeta("addToHistory", false)
        .setMeta("preventUpdate", true);
      editor.view.dispatch(tr);
    }
    host.querySelectorAll(toggleSelector).forEach((toggle, index) => {
      if (openToggles[index]) toggle.querySelector<HTMLElement>(":scope > button")?.click();
    });
    if (start !== null) placeCaret(editor, source, start);
    const kept = beforeRemount.current;
    if (kept) {
      const { tr, schema, doc } = editor.state;
      const keptDoc = schema.nodeFromJSON(kept.doc);
      if (!keptDoc.eq(doc)) tr.replaceWith(0, doc.content.size, keptDoc.content);
      editor.view.dispatch(tr.setSelection(Selection.fromJSON(tr.doc, kept.selection)));
      return editor;
    }
    const typed = readTyped?.() ?? "";
    if (typed !== "") editor.view.dispatch(editor.state.tr.insertText(typed));
    return editor;
  });

  useLayoutEffect(() => {
    const host = hostRef.current;
    const container = containerRef.current;
    if (!host || !container) return;
    const editor = create(host, container);
    return () => {
      const { doc, selection } = editor.state;
      beforeRemount.current = { doc: doc.toJSON(), selection: selection.toJSON() };
      setReady(null);
      editor.destroy();
    };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      replaceWith: (next) => {
        const editor = ready?.editor;
        const opened = editor ? openMarkdown(editor.schema, next) : null;
        if (!editor || !opened) return false;
        openedRef.current = opened;
        const tr = replaceDoc(editor.state, opened.doc);
        if (tr) editor.view.dispatch(tr);
        return true;
      },
      openToggles: () =>
        [...(hostRef.current?.querySelectorAll(toggleSelector) ?? [])].map((toggle) =>
          toggle.classList.contains("is-open"),
        ),
    }),
    [ready],
  );

  useEffect(() => {
    if (ready && !ready.editor.isDestroyed) ready.editor.setEditable(!locked, false);
  }, [ready, locked]);

  useLayoutEffect(() => {
    if (ready && !ready.editor.isDestroyed) applyAttributes(ready.editor.view.dom, attributes);
  }, [ready, attributes]);

  return (
    <div
      ref={containerRef}
      className={cn("markdown-editor relative min-w-0", className)}
      data-placeholder-lines={placeholderOnEveryLine ? "every" : "only"}
      style={ready || height === undefined ? undefined : { minHeight: height }}
    >
      <div ref={labelsRef} hidden>
        {calloutKinds.map((kind) => (
          <CalloutLabel key={kind} kind={kind} />
        ))}
      </div>
      <div ref={hostRef} className={scrollClassName} />
      <EditorPopups
        dom={ready && !ready.editor.isDestroyed ? ready.editor.view.dom : null}
        slashStore={slashStore}
        slashElement={slashElement}
        mentionStore={mentionStore}
        mentionElement={mentionElement}
      />
      {ready && !locked ? (
        <>
          <FormatToolbar
            editor={ready.editor}
            container={ready.container}
            withLists={tools === "compact"}
          />
          {tools === "full" ? (
            <BlockHandle
              editor={ready.editor}
              container={ready.container}
              besideLine={blocksBesideText && hasMouse}
              slot={slot}
              onMenuOpenChange={onMenuOpenChange}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}
