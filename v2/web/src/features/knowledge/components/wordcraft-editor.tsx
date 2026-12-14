// Wordcraft host (owner decision 2026-12-13): the .docx editor served by the API under /editor/,
// framed same-origin with `?host=parent` (HOSTING.md "The parent bridge"). Loaded only by the
// knowledge new/edit route chunks; the iframe src is set only when this component mounts.
//
// Protocol (Wordcraft 0.21.0, contract `craft-web-host` v1):
//   app → page  wordcraft:ready {version, appVersion} · wordcraft:save {name, saveAs, bytes}
//               wordcraft:dirty {dirty} · wordcraft:failed {error}
//   page → app  wordcraft:open {name, bytes}
// 0.21.0 has no `wordcraft:fonts`/`wordcraft:saved` messages; the control API on the frame
// (`window.wordcraft.execute`) is used for "Save As .docx" (Markdown import), the author name and
// the host's own Save button. Every message is checked for origin AND source (the frame's window).
//
// Saves: a `.docx`/`.docm` file → `onSave` (the page uploads it). Any other file (PDF, PNG,
// Markdown, ODT … exports) is a copy for the user → browser download.
// Missing-fonts dialog (Aptos): the app's own "Don't show this again" preference
// (`fontDownloadNotice = false` in its localStorage config, same origin) is set before the frame
// loads, so the dialog never blocks typing.
import { useLingui } from "@lingui/react/macro";
import { useEffect, useImperativeHandle, useRef, useState, type Ref, type RefObject } from "react";

import { SkeletonBlock } from "@/shared/async/skeletons";
import { saveBlob } from "@/shared/lib/download";
import { cn } from "@/shared/lib/utils";

const CONFIG_KEY = "wordcraft/config.toml";
const CONFIG_DEFAULTS: readonly [string, string][] = [
  ["fontDownloadNotice", "false"],
  ["showDiscord", "false"],
  ["startScreen", "false"],
  // Document titles would otherwise stay in this browser's storage ("Recent").
  ["recent", "[]"],
];

/** Rewrite the top-level keys of one stored editor config (before the first `[table]`). */
function rewriteConfig(key: string, createIfMissing: boolean) {
  const current = localStorage.getItem(key);
  if (!current) {
    if (createIfMissing) {
      localStorage.setItem(
        key,
        `schema_version = 1\n${CONFIG_DEFAULTS.map(([k, v]) => `${k} = ${v}`).join("\n")}\n`,
      );
    }
    return;
  }
  const tableAt = current.search(/^\[/mu);
  let head = tableAt === -1 ? current : current.slice(0, tableAt);
  const tail = tableAt === -1 ? "" : current.slice(tableAt);
  for (const [name, value] of CONFIG_DEFAULTS) {
    const line = new RegExp(`^${name}\\s*=.*$`, "mu");
    head = line.test(head)
      ? head.replace(line, `${name} = ${value}`)
      : `${head.replace(/\n*$/u, "\n")}${name} = ${value}\n`;
  }
  const next = `${head}${tail && !head.endsWith("\n\n") ? "\n" : ""}${tail}`;
  if (next !== current) localStorage.setItem(key, next);
}

/** The editor's preferences, and its backup copy (`.bak`), without remembered titles. */
function prepareWordcraftConfig() {
  try {
    rewriteConfig(CONFIG_KEY, true);
    rewriteConfig(`${CONFIG_KEY}.bak`, false);
  } catch {
    // Storage blocked: the dialog may show; it can still be closed.
  }
}

const MEDIA_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  md: "text/markdown",
  txt: "text/plain",
  html: "text/html",
  odt: "application/vnd.oasis.opendocument.text",
  rtf: "application/rtf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  docm: "application/vnd.ms-word.document.macroEnabled.12",
};

function extensionOf(name: string): string {
  return /\.([a-z0-9]+)$/iu.exec(name)?.[1]?.toLowerCase() ?? "";
}

export function isWordDocumentName(name: string): boolean {
  const ext = extensionOf(name);
  return ext === "docx" || ext === "docm";
}

type WordcraftApi = { execute: (command: string, params?: unknown) => Promise<unknown> };

function frameApi(frame: HTMLIFrameElement | null): WordcraftApi | undefined {
  const win = frame?.contentWindow as (Window & { wordcraft?: WordcraftApi }) | null | undefined;
  return win?.wordcraft;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])';

/** Next/previous focusable element of the host page around `from` (DOM order, visible only). */
function focusNeighbour(from: HTMLElement, back: boolean) {
  const all = [...document.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => el === from || (el.getClientRects().length > 0 && !el.closest("[inert]")),
  );
  const at = all.indexOf(from);
  const next = all[back ? at - 1 : at + 1];
  if (next) next.focus();
  else from.blur();
}

/**
 * Keyboard and focus with the editor frame (WCAG 2.1.2 / 2.4.3):
 * - The editor focuses itself when it starts. Focus may only enter the frame by the user's own
 *   click/tap in it or Tab/Shift+Tab; otherwise it goes back where it was (e.g. the Title field).
 * - The editor uses Tab itself (indent, table cells). Esc then Tab / Shift+Tab leaves the frame
 *   to the next / previous field of the page.
 * Same-origin frame: its document is reachable once loaded.
 */
function useFrameFocus(frameRef: RefObject<HTMLIFrameElement | null>) {
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    let allowUntil = 0;
    let lastHost: HTMLElement | null =
      document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : null;
    let escArmed = false;
    const allow = (ms: number) => {
      allowUntil = performance.now() + ms;
    };

    const onHostFocusIn = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement && event.target !== frame) lastHost = event.target;
    };
    const onHostKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Tab") allow(200);
    };
    const onHostBlur = () => {
      setTimeout(() => {
        if (document.activeElement !== frame || performance.now() < allowUntil) return;
        // The editor took focus on its own: give it back.
        const inner = frame.contentDocument?.activeElement as { blur?: () => void } | null;
        inner?.blur?.();
        if (lastHost?.isConnected) lastHost.focus({ preventScroll: true });
        else frame.blur();
      }, 0);
    };

    const onInnerPointer = () => allow(1000);
    const onInnerKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        escArmed = true;
        return;
      }
      if (event.key === "Tab" && escArmed) {
        escArmed = false;
        event.preventDefault();
        event.stopImmediatePropagation();
        focusNeighbour(frame, event.shiftKey);
        return;
      }
      if (!["Shift", "Control", "Alt", "Meta"].includes(event.key)) escArmed = false;
    };
    let innerWindow: Window | null = null;
    const attachInner = () => {
      const win = frame.contentWindow;
      if (!win || win === innerWindow) return;
      innerWindow = win;
      win.addEventListener("pointerdown", onInnerPointer, true);
      win.addEventListener("keydown", onInnerKeyDown, true);
    };
    const detachInner = () => {
      innerWindow?.removeEventListener("pointerdown", onInnerPointer, true);
      innerWindow?.removeEventListener("keydown", onInnerKeyDown, true);
      innerWindow = null;
    };
    const onLoad = () => {
      detachInner();
      attachInner();
    };

    document.addEventListener("focusin", onHostFocusIn);
    document.addEventListener("keydown", onHostKeyDown, true);
    window.addEventListener("blur", onHostBlur);
    frame.addEventListener("load", onLoad);
    if (
      frame.contentDocument?.readyState === "complete" &&
      frame.contentWindow?.location.href !== "about:blank"
    ) {
      attachInner();
    }
    return () => {
      document.removeEventListener("focusin", onHostFocusIn);
      document.removeEventListener("keydown", onHostKeyDown, true);
      window.removeEventListener("blur", onHostBlur);
      frame.removeEventListener("load", onLoad);
      detachInner();
    };
  }, [frameRef]);
}

export type WordcraftSource = {
  /** File name shown in the editor (`.docx` / `.docm`, or `.md` for an import). */
  name: string;
  bytes: ArrayBuffer | Uint8Array;
  /**
   * Import (Markdown or blank): right after opening, "Save As" `docxName` so the editor's own
   * Save produces a .docx from then on. That first file is not uploaded.
   */
  docxName?: string | undefined;
};

export type SavedFile = { name: string; bytes: Blob };

export interface WordcraftHandle {
  /** Ask the editor to save (same as its Save button) and resolve with the .docx it produced. */
  requestSave: () => Promise<SavedFile>;
  /** Export a PDF copy; it arrives as `wordcraft:save` and is downloaded. */
  exportPdf: (fileName: string) => Promise<void>;
}

type Phase = "loading" | "ready" | "open" | "failed";

const SAVE_TIMEOUT_MS = 20_000;

/** The editor didn't hand over its file (timed out or refused). The draft stays in the editor. */
export class EditorSaveError extends Error {
  constructor() {
    super("editor save failed");
    this.name = "EditorSaveError";
  }
}

export function WordcraftEditor({
  source,
  author,
  onSave,
  onDirtyChange,
  onFailed,
  handleRef,
  className,
}: {
  /** The document to open; `null` while it is loading (the frame boots in parallel). */
  source: WordcraftSource | null;
  author: string;
  /** The user saved inside the editor (Ctrl+S, Save button) and it produced a Word file. */
  onSave: (file: SavedFile) => void;
  onDirtyChange: (dirty: boolean) => void;
  onFailed?: (error: string) => void;
  handleRef?: Ref<WordcraftHandle>;
  className?: string;
}) {
  const { t } = useLingui();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  // Set the editor's preferences (idempotent), then load the frame: only now, the chunk mounted.
  // The author is fixed for this mount (the signed-in user).
  const [frameSrc] = useState(() => {
    prepareWordcraftConfig();
    return `/editor/?host=parent&author=${encodeURIComponent(author)}`;
  });
  // Mutable bridge state (read inside the message listener).
  const bridge = useRef({
    converting: false,
    opened: false,
    /** The Word file name the editor saves under (`file.saveAs` on every requested save). */
    docName: "Document.docx",
    /** The imported (non-Word) file name, until the editor saved it as Word. */
    importName: null as string | null,
    waiting: null as null | {
      resolve: (file: SavedFile) => void;
      reject: (error: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    },
  });
  // Latest callbacks without re-subscribing the listener.
  const callbacks = useRef({ onSave, onDirtyChange, onFailed });
  useEffect(() => {
    callbacks.current = { onSave, onDirtyChange, onFailed };
  });

  // Leaving the editor: drop the titles the editor remembered ("Recent").
  useEffect(() => () => prepareWordcraftConfig(), []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const frame = frameRef.current;
      if (event.origin !== window.location.origin) return;
      if (!frame || event.source !== frame.contentWindow) return;
      const data: unknown = event.data;
      if (!data || typeof data !== "object") return;
      const message = data as {
        type?: unknown;
        name?: unknown;
        bytes?: unknown;
        dirty?: unknown;
        error?: unknown;
        saveAs?: unknown;
      };
      switch (message.type) {
        case "wordcraft:ready":
          setPhase((p) => (p === "loading" ? "ready" : p));
          break;
        case "wordcraft:dirty":
          if (bridge.current.opened && !bridge.current.converting) {
            callbacks.current.onDirtyChange(message.dirty === true);
          }
          break;
        case "wordcraft:failed":
          setPhase("failed");
          callbacks.current.onFailed?.(typeof message.error === "string" ? message.error : "");
          break;
        case "wordcraft:save": {
          if (!(message.bytes instanceof ArrayBuffer) || typeof message.name !== "string") return;
          const name = message.name;
          const ext = extensionOf(name);
          const blob = new Blob([message.bytes], {
            type: MEDIA_TYPES[ext] ?? "application/octet-stream",
          });
          if (isWordDocumentName(name)) bridge.current.importName = null;
          const waiting = bridge.current.waiting;
          if (waiting && isWordDocumentName(name)) {
            // A requested save (Create / Save knowledge). It also ends a pending conversion.
            bridge.current.waiting = null;
            bridge.current.converting = false;
            clearTimeout(waiting.timer);
            waiting.resolve({ name, bytes: blob });
            break;
          }
          if (bridge.current.converting && isWordDocumentName(name)) {
            // The import's "Save As .docx": the editor now edits a Word file. Not an upload.
            bridge.current.converting = false;
            callbacks.current.onDirtyChange(false);
            break;
          }
          if (
            !isWordDocumentName(name) &&
            message.saveAs === false &&
            bridge.current.importName !== null &&
            name === bridge.current.importName
          ) {
            // Ctrl+S while the import is still the Markdown file (its conversion didn't take):
            // save it as the Word file instead; that arrives as a .docx and is uploaded.
            void frameApi(frameRef.current)
              ?.execute("file.saveAs", { path: bridge.current.docName })
              .catch(() => undefined);
            break;
          }
          if (!isWordDocumentName(name)) {
            saveBlob(blob, name);
            break;
          }
          callbacks.current.onSave({ name, bytes: blob });
          break;
        }
        default:
          break;
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useFrameFocus(frameRef);

  // Open the document once both the editor and the bytes are there.
  useEffect(() => {
    if (phase !== "ready" || !source || bridge.current.opened) return;
    const frame = frameRef.current;
    const win = frame?.contentWindow;
    if (!win) return;
    bridge.current.opened = true;
    bridge.current.docName = source.docxName ?? source.name;
    bridge.current.importName = source.docxName ? source.name : null;
    // A copy: the editor may transfer/detach what it receives.
    const bytes = source.bytes instanceof Uint8Array ? source.bytes.slice() : source.bytes.slice(0);
    win.postMessage({ type: "wordcraft:open", name: source.name, bytes }, window.location.origin);
    const api = frameApi(frame);
    // Requests run after the open message (one ordered channel).
    void api?.execute("file.setAuthor", { name: author }).catch(() => undefined);
    if (source.docxName) {
      bridge.current.converting = true;
      void api?.execute("file.saveAs", { path: source.docxName }).catch(() => {
        bridge.current.converting = false;
      });
    }
    setPhase("open");
  }, [phase, source, author]);

  useImperativeHandle(handleRef, () => ({
    exportPdf: async (fileName: string) => {
      const api = frameApi(frameRef.current);
      if (!api || !bridge.current.opened) throw new Error("editor not ready");
      await api.execute("file.exportPdf", { path: fileName });
    },
    requestSave: () =>
      new Promise<SavedFile>((resolve, reject) => {
        const api = frameApi(frameRef.current);
        if (!api || !bridge.current.opened) {
          reject(new EditorSaveError());
          return;
        }
        if (bridge.current.waiting) {
          clearTimeout(bridge.current.waiting.timer);
          bridge.current.waiting.reject(new EditorSaveError());
        }
        const timer = setTimeout(() => {
          if (bridge.current.waiting?.timer === timer) bridge.current.waiting = null;
          reject(new EditorSaveError());
        }, SAVE_TIMEOUT_MS);
        bridge.current.waiting = { resolve, reject, timer };
        // "Save As" under the Word name, not "Save": it always yields a .docx, also when the
        // Markdown/blank import's conversion has not happened (yet), so a retry never waits on a
        // file the editor hands over as .md.
        // Two editor frames first, so keystrokes typed just before are in the document.
        const win = frameRef.current?.contentWindow;
        const frames = new Promise<void>((done) => {
          if (!win) return done();
          win.requestAnimationFrame(() => win.requestAnimationFrame(() => done()));
          setTimeout(done, 250);
        });
        frames
          .then(() => api.execute("file.saveAs", { path: bridge.current.docName }))
          .catch(() => {
            if (bridge.current.waiting?.timer !== timer) return;
            bridge.current.waiting = null;
            clearTimeout(timer);
            reject(new EditorSaveError());
          });
      }),
  }));

  return (
    <div
      className={cn(
        "relative h-[calc(100dvh-12rem)] min-h-[32rem] w-full overflow-hidden rounded-xl border bg-muted",
        className,
      )}
    >
      <iframe
        ref={frameRef}
        src={frameSrc}
        title={t`Document editor`}
        // The editor has no Indonesian interface (Wordcraft 0.21.0); its text is English.
        lang="en"
        allow="clipboard-read; clipboard-write; fullscreen"
        className="absolute inset-0 size-full border-0"
      />
      {phase === "loading" || (phase === "ready" && !source) ? (
        <div
          className="absolute inset-0 grid content-start gap-3 bg-background p-4"
          aria-hidden="true"
        >
          <SkeletonBlock className="h-10 rounded-lg" />
          <SkeletonBlock className="h-full min-h-64 rounded-lg" />
        </div>
      ) : null}
      {phase === "loading" || (phase === "ready" && !source) ? (
        <p role="status" className="sr-only">
          {t`Loading editor…`}
        </p>
      ) : null}
      {phase === "failed" ? (
        <div
          role="alert"
          className="absolute inset-0 grid place-content-center bg-background p-6 text-center text-sm"
        >
          {t`The editor couldn’t start in this browser`}
        </div>
      ) : null}
    </div>
  );
}
