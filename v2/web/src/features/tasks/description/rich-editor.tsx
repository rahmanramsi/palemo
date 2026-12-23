import "@/features/tasks/description/description-editor.css";

import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { Editor, Extension } from "@tiptap/core";
import { Placeholder } from "@tiptap/extensions";
import { Slice } from "@tiptap/pm/model";
import {
  useEffect,
  useEffectEvent,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type Ref,
} from "react";
import { createPortal } from "react-dom";

import { BlockHandle } from "@/features/tasks/description/block-handle";
import { moveUnitBy, unitAtSelection } from "@/features/tasks/description/blocks";
import { FormatToolbar } from "@/features/tasks/description/format-toolbar";
import {
  openDescription,
  type OpenedDescription,
} from "@/features/tasks/description/from-markdown";
import { matchingGroups } from "@/features/tasks/description/insert-items";
import { InsertMenu, optionId } from "@/features/tasks/description/insert-menu";
import { descriptionExtensions } from "@/features/tasks/description/schema";
import { createSlashStore, slashCommand } from "@/features/tasks/description/slash-command";
import { composeDescription } from "@/features/tasks/description/to-markdown";
import { CalloutLabel } from "@/shared/lib/callout-label";
import { calloutKinds, type CalloutKind } from "@/shared/lib/markdown-blocks";
import { markdownClass } from "@/shared/lib/markdown-classes";
import { cn } from "@/shared/lib/utils";

export type EditorStart = { x: number; y: number } | "end";
export type EditorActions = {
  replaceWith: (source: string) => boolean;
  openToggles: () => boolean[];
};

const gutterPx = 56;
const toggleSelector = "[data-type='details']";

function moveBlock(step: -1 | 1) {
  return ({ editor }: { editor: Editor }): boolean => {
    const unit = unitAtSelection(editor.state);
    const tr = unit ? moveUnitBy(editor.state, unit, step) : null;
    if (tr) editor.view.dispatch(tr);
    return true;
  };
}

const blockShortcuts = Extension.create({
  name: "blockShortcuts",
  addKeyboardShortcuts: () => ({
    "Alt-Shift-ArrowUp": moveBlock(-1),
    "Alt-Shift-ArrowDown": moveBlock(1),
  }),
});

function hasGutter(host: HTMLElement): boolean {
  if (!window.matchMedia("(pointer: fine)").matches) return false;
  const column = host.closest("[data-task-column]");
  if (!column) return false;
  return host.getBoundingClientRect().left - column.getBoundingClientRect().left >= gutterPx;
}

export function RichEditor({
  ref,
  source,
  start,
  height,
  openToggles,
  slot,
  onChange,
  onMenuOpenChange,
}: {
  ref: Ref<EditorActions>;
  source: string;
  start: EditorStart;
  height: number;
  openToggles: readonly boolean[];
  slot: HTMLElement | null;
  onChange: (read: () => string) => void;
  onMenuOpenChange: (open: boolean) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const menuId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const openedRef = useRef<OpenedDescription | null>(null);
  const [slashStore] = useState(createSlashStore);
  const [slashElement] = useState(() => {
    const element = document.createElement("div");
    element.className = "z-40";
    return element;
  });
  const slash = useSyncExternalStore(slashStore.subscribe, slashStore.get);
  const [ready, setReady] = useState<{
    editor: Editor;
    container: HTMLElement;
    gutter: boolean;
  } | null>(null);
  const label = t`Description`;

  const create = useEffectEvent((host: HTMLElement, container: HTMLElement) => {
    const editor: Editor = new Editor({
      element: host,
      injectCSS: false,
      extensions: [
        ...descriptionExtensions(
          { taskCheckbox: t`Checklist item`, openToggle: t`Expand`, closeToggle: t`Collapse` },
          {
            callout:
              () =>
              ({ node }) => {
                const kind = node.attrs["kind"] as CalloutKind;
                const dom = document.createElement("aside");
                dom.className = markdownClass.callout;
                dom.dataset["callout"] = kind;
                const template = labelsRef.current?.children[calloutKinds.indexOf(kind)];
                const calloutLabel = template?.cloneNode(true) as HTMLElement | undefined;
                if (calloutLabel) {
                  calloutLabel.contentEditable = "false";
                  dom.append(calloutLabel);
                }
                const contentDOM = document.createElement("div");
                contentDOM.className = markdownClass.calloutBody;
                dom.append(contentDOM);
                return {
                  dom,
                  contentDOM,
                  update: (next) => next.type === node.type && next.attrs["kind"] === kind,
                };
              },
          },
        ),
        Placeholder.configure({ placeholder: t`Add description`, showOnlyCurrent: false }),
        blockShortcuts,
        slashCommand({
          store: slashStore,
          element: slashElement,
          container,
          find: (query) => matchingGroups(query, (message) => i18n._(message)),
        }),
      ],
      editorProps: {
        attributes: {
          class: cn(markdownClass.root, "min-h-6 max-w-none text-sm/6 md:text-sm/6"),
          role: "textbox",
          "aria-multiline": "true",
          "aria-label": label,
        },
        clipboardTextParser: (text, _context, plain, view) => {
          const parsed = plain ? null : openDescription(view.state.schema, text);
          if (parsed) return new Slice(parsed.doc.content, 1, 1);
          const { schema } = view.state;
          const lines = text
            .split(/\r?\n/)
            .map((line) => schema.node("paragraph", null, line === "" ? [] : [schema.text(line)]));
          return new Slice(schema.node("doc", null, lines).content, 1, 1);
        },
      },
      onCreate: ({ editor: created }) =>
        setReady({ editor: created, container, gutter: hasGutter(host) }),
      onUpdate: ({ editor: changed }) => {
        const { doc } = changed.state;
        onChange(() => (openedRef.current ? composeDescription(openedRef.current, doc) : source));
      },
    });
    const opened = openDescription(editor.schema, source);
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
    const at =
      start === "end" ? null : editor.view.posAtCoords({ left: start.x, top: start.y })?.pos;
    editor.commands.focus(at ?? "end", { scrollIntoView: start === "end" });
    editor.view.focus();
    return editor;
  });

  useLayoutEffect(() => {
    const host = hostRef.current;
    const container = containerRef.current;
    if (!host || !container) return;
    const editor = create(host, container);
    return () => {
      setReady(null);
      editor.destroy();
    };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      replaceWith: (next) => {
        const editor = ready?.editor;
        const opened = editor ? openDescription(editor.schema, next) : null;
        if (!editor || !opened) return false;
        const { doc } = editor.state;
        openedRef.current = opened;
        const from = doc.content.findDiffStart(opened.doc.content);
        const end = doc.content.findDiffEnd(opened.doc.content);
        if (from === null || !end) return true;
        const overlap = Math.max(0, from - Math.min(end.a, end.b));
        const tr = editor.state.tr
          .replace(from, end.a + overlap, opened.doc.slice(from, end.b + overlap))
          .setMeta("addToHistory", false)
          .setMeta("preventUpdate", true);
        editor.view.dispatch(tr);
        return true;
      },
      openToggles: () =>
        [...(hostRef.current?.querySelectorAll(toggleSelector) ?? [])].map((toggle) =>
          toggle.classList.contains("is-open"),
        ),
    }),
    [ready],
  );

  const active = slash?.active;
  useEffect(() => {
    if (!ready || ready.editor.isDestroyed) return;
    const { dom } = ready.editor.view;
    if (slash) {
      dom.setAttribute("aria-controls", menuId);
      if (active) dom.setAttribute("aria-activedescendant", optionId(menuId, active));
    } else {
      dom.removeAttribute("aria-controls");
      dom.removeAttribute("aria-activedescendant");
    }
  }, [ready, slash, active, menuId]);

  return (
    <div
      ref={containerRef}
      className="description-editor relative min-w-0"
      style={ready ? undefined : { minHeight: height }}
    >
      <div ref={labelsRef} hidden>
        {calloutKinds.map((kind) => (
          <CalloutLabel key={kind} kind={kind} />
        ))}
      </div>
      <div ref={hostRef} />
      {createPortal(
        slash ? (
          <InsertMenu
            id={menuId}
            groups={slash.groups}
            active={slash.active}
            onActive={(id) => slashStore.set({ ...slash, active: id })}
            onPick={slash.pick}
          />
        ) : null,
        slashElement,
      )}
      {ready ? (
        <>
          <FormatToolbar editor={ready.editor} container={ready.container} />
          <BlockHandle
            editor={ready.editor}
            container={ready.container}
            compactSlot={ready.gutter ? null : slot}
            onMenuOpenChange={onMenuOpenChange}
          />
        </>
      ) : null}
    </div>
  );
}
