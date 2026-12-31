import "@/features/knowledge/document/editor/document.css";

import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Selection } from "@tiptap/pm/state";
import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { openStored, storedFrom } from "@/features/knowledge/document/editor/canonical";
import { withWaitingComments } from "@/features/knowledge/document/editor/comment-mark";
import { createDocumentEditor } from "@/features/knowledge/document/editor/create-editor";
import { setHook, type SlashParts } from "@/features/knowledge/document/editor/editor-hooks";
import type {
  InsertPart,
  InsertPartGroup,
} from "@/features/knowledge/document/editor/insert-parts";
import { lineUnderBlocks } from "@/features/knowledge/document/editor/line-under-blocks";
import { appPathOf } from "@/features/knowledge/document/editor/link-address";
import {
  insertPictures,
  PICTURE_TYPES,
  Pictures,
} from "@/features/knowledge/document/editor/pictures";
import { RemoteChanges } from "@/features/knowledge/document/editor/remote-changes";
import type {
  DocumentEditorHandle,
  DocumentEditorProps,
} from "@/features/knowledge/document/editor/types";
import { createPopupElement, createPopupStore } from "@/shared/editor/popup-list";
import { cn } from "@/shared/lib/utils";

type Running = { editor: Editor; remote: RemoteChanges };

function fill(editor: Editor, content: Node) {
  const { tr, doc } = editor.state;
  tr.replaceWith(0, doc.content.size, content.content)
    .setMeta("addToHistory", false)
    .setMeta("preventUpdate", true);
  tr.setSelection(Selection.atStart(tr.doc));
  editor.view.dispatch(tr);
}

function focusAt(editor: Editor, at: "start" | "end" | "caret") {
  const { state, view } = editor;
  if (at !== "caret") {
    const selection = at === "start" ? Selection.atStart(state.doc) : Selection.atEnd(state.doc);
    view.dispatch(state.tr.setSelection(selection).scrollIntoView());
  }
  view.focus();
}

export function DocumentEditor({
  ref,
  documentId,
  content,
  editable,
  mediaBase,
  label,
  autoFocus = null,
  uploadPicture,
  onChange,
  onReady,
  onOpenLink,
  onLeaveUp,
  className,
}: DocumentEditorProps) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const hostRef = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const running = useRef<Running | null>(null);
  const beforeRemount = useRef<{ doc: Node; selection: Selection } | null>(null);
  const [slash] = useState<SlashParts>(() => ({
    store: createPopupStore<InsertPartGroup, InsertPart>(),
    element: createPopupElement(),
  }));
  const hint = t`Type / for menu`;
  const latest = useRef({ uploadPicture, onChange, onOpenLink, onLeaveUp, label, hint, i18n });
  useLayoutEffect(() => {
    latest.current = { uploadPicture, onChange, onOpenLink, onLeaveUp, label, hint, i18n };
  });

  const start = useEffectEvent((host: HTMLElement): Running => {
    const editor = createDocumentEditor({
      host,
      documentId,
      mediaBase,
      editable,
      label: () => latest.current.label,
      pictures: new Pictures(
        () => latest.current.i18n,
        () => latest.current.uploadPicture,
      ),
      slash,
      i18n: () => latest.current.i18n,
      hint: () => latest.current.hint,
      onLeaveUp: () => {
        latest.current.onLeaveUp?.();
        return latest.current.onLeaveUp !== undefined;
      },
      onChange: () => latest.current.onChange?.(),
    });
    try {
      const kept = beforeRemount.current;
      const doc = kept
        ? editor.schema.nodeFromJSON(kept.doc.toJSON())
        : openStored(editor.schema, content);
      fill(editor, doc);
      if (kept) {
        const selection = Selection.fromJSON(editor.state.doc, kept.selection.toJSON());
        editor.view.dispatch(editor.state.tr.setSelection(selection));
      }
    } catch (error) {
      editor.destroy();
      throw error;
    }
    setHook(editor, "choosePicture", () => fileInput.current?.click());
    setHook(editor, "openAddress", (href) => {
      const { onOpenLink: open } = latest.current;
      const path = appPathOf(href, window.location.origin);
      if (open && path !== null) open(path);
      else window.open(href, "_blank", "noopener,noreferrer");
    });
    host.addEventListener("mousedown", (event) => {
      if (!editor.isDestroyed) lineUnderBlocks(editor.view, event);
    });
    if (autoFocus) focusAt(editor, autoFocus);
    return { editor, remote: new RemoteChanges(editor) };
  });
  const announce = useEffectEvent((editor: Editor) => onReady?.(editor));

  useLayoutEffect(() => {
    if (!hostRef.current) return;
    const now = start(hostRef.current);
    running.current = now;
    announce(now.editor);
    return () => {
      const { doc, selection } = now.editor.state;
      beforeRemount.current = { doc, selection };
      running.current = null;
      now.remote.stop();
      now.editor.destroy();
    };
  }, []);

  useEffect(() => {
    const editor = running.current?.editor;
    if (editor && editor.isEditable !== editable) editor.setEditable(editable, false);
  }, [editable]);

  useEffect(() => {
    const editor = running.current?.editor;
    if (editor) editor.view.setProps({});
  }, [label, hint]);

  useImperativeHandle(
    ref,
    (): DocumentEditorHandle => ({
      get editor() {
        return running.current?.editor ?? null;
      },
      stored: () => {
        const doc = running.current?.remote.doc() ?? beforeRemount.current?.doc;
        return doc ? storedFrom(doc) : content;
      },
      text: () => {
        const doc = running.current?.remote.doc() ?? beforeRemount.current?.doc;
        return doc?.textBetween(0, doc.content.size, "\n", "\n") ?? "";
      },
      applyRemote: (next) => {
        const now = running.current;
        if (!now) return;
        const target = openStored(now.editor.schema, next);
        now.remote.apply(withWaitingComments(now.editor, target));
      },
      setContent: (next) => {
        const editor = running.current?.editor;
        if (!editor) return;
        const { tr, doc, schema } = editor.state;
        tr.replaceWith(0, doc.content.size, openStored(schema, next).content);
        editor.view.dispatch(tr.setSelection(Selection.atStart(tr.doc)));
      },
      focus: (at = "caret") => {
        const editor = running.current?.editor;
        if (editor) focusAt(editor, at);
      },
    }),
    [content],
  );

  return (
    <>
      <div ref={hostRef} className={cn("doc-editor", className)} />
      <input
        ref={fileInput}
        type="file"
        hidden
        multiple
        accept={PICTURE_TYPES.join(",")}
        tabIndex={-1}
        aria-label={t`Image`}
        onChange={(event) => {
          const files = [...(event.currentTarget.files ?? [])];
          event.currentTarget.value = "";
          const editor = running.current?.editor;
          if (!editor || files.length === 0) return;
          insertPictures(editor, files);
          editor.view.focus();
        }}
      />
    </>
  );
}
