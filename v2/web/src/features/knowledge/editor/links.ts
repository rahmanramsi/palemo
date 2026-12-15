import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

import type { KnowledgeLinkTargetType } from "@/api/generated/model/knowledgeLinkTargetType";
import type {
  DocumentOpenContext,
  WordcraftApi,
  WordcraftHandle,
} from "@/features/knowledge/components/wordcraft-editor";

const TARGET_SEGMENT: Record<KnowledgeLinkTargetType, string> = {
  objective: "objectives",
  kpi: "kpis",
  project: "projects",
  task: "tasks",
};

const APP_ROUTE = /^\/(objectives|kpis|projects|tasks|knowledge)\/[0-9a-f-]{36}(?:\/[\w-]*)?\/?$/iu;

export function targetPath(type: KnowledgeLinkTargetType, id: string): string {
  return `/${TARGET_SEGMENT[type]}/${encodeURIComponent(id)}`;
}

export function targetUrl(type: KnowledgeLinkTargetType, id: string): string {
  return new URL(targetPath(type, id), window.location.origin).href;
}

export function appRouteOf(href: string): string | null {
  try {
    const url = new URL(href);
    if (url.origin !== window.location.origin || !APP_ROUTE.test(url.pathname)) return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}

async function selectedText(api: { execute: WordcraftApi["execute"] }): Promise<string> {
  const result = (await api.execute("document.selection").catch(() => null)) as {
    text?: unknown;
  } | null;
  return typeof result?.text === "string" ? result.text : "";
}

function isLinkShortcut(event: KeyboardEvent): boolean {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "k"
  );
}

export type EditorLinkRequest = { selection: string };

export function useEditorLinking(editorRef: RefObject<WordcraftHandle | null>) {
  const [request, setRequest] = useState<EditorLinkRequest | null>(null);
  const selection = useRef("");
  const detach = useRef<(() => void) | null>(null);

  useEffect(() => () => detach.current?.(), []);

  const attach = useCallback(({ api, win }: DocumentOpenContext) => {
    detach.current?.();
    let queued = false;
    const refresh = () => {
      if (queued) return;
      queued = true;
      win.requestAnimationFrame(() => {
        queued = false;
        void selectedText(api).then((text) => {
          selection.current = text;
        });
      });
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isLinkShortcut(event) || selection.current === "") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setRequest({ selection: selection.current });
    };
    win.addEventListener("keyup", refresh, true);
    win.addEventListener("pointerup", refresh, true);
    win.addEventListener("keydown", onKeyDown, true);
    detach.current = () => {
      win.removeEventListener("keyup", refresh, true);
      win.removeEventListener("pointerup", refresh, true);
      win.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);

  const start = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) {
      setRequest({ selection: "" });
      return;
    }
    void selectedText(editor).then((text) => setRequest({ selection: text }));
  }, [editorRef]);

  const insert = useCallback(
    async (type: KnowledgeLinkTargetType, id: string, label: string) => {
      const editor = editorRef.current;
      if (!editor) return;
      const url = targetUrl(type, id);
      await editor.execute("insert.link", request?.selection ? { url } : { url, text: label });
    },
    [editorRef, request],
  );

  const close = useCallback(() => {
    setRequest(null);
    requestAnimationFrame(() => editorRef.current?.focus());
  }, [editorRef]);

  return { request, attach, start, insert, close };
}
