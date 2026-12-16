import { useLingui } from "@lingui/react/macro";
import { useEffect, useImperativeHandle, useRef, useState, type Ref, type RefObject } from "react";

import { appRouteOf } from "@/features/knowledge/editor/links";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { saveBlob } from "@/shared/lib/download";
import { cn } from "@/shared/lib/utils";

const CONFIG_KEY = "wordcraft/config.toml";
const QUIET_PRIVATE_EDITOR_PREFERENCES: readonly [string, string][] = [
  ["fontDownloadNotice", "false"],
  ["showDiscord", "false"],
  ["startScreen", "false"],
  ["recent", "[]"],
  ["uiScale", "100"],
];

function rewriteConfig(
  key: string,
  createIfMissing: boolean,
  preferences: readonly [string, string][] = QUIET_PRIVATE_EDITOR_PREFERENCES,
) {
  const current = localStorage.getItem(key);
  if (!current) {
    if (createIfMissing) {
      localStorage.setItem(
        key,
        `schema_version = 1\n${preferences.map(([k, v]) => `${k} = ${v}`).join("\n")}\n`,
      );
    }
    return;
  }
  const tableAt = current.search(/^\[/mu);
  let head = tableAt === -1 ? current : current.slice(0, tableAt);
  const tail = tableAt === -1 ? "" : current.slice(tableAt);
  for (const [name, value] of preferences) {
    const line = new RegExp(`^${name}\\s*=.*$`, "mu");
    head = line.test(head)
      ? head.replace(line, `${name} = ${value}`)
      : `${head.replace(/\n*$/u, "\n")}${name} = ${value}\n`;
  }
  const next = `${head}${tail && !head.endsWith("\n\n") ? "\n" : ""}${tail}`;
  if (next !== current) localStorage.setItem(key, next);
}

const FIRST_RUN_KEY = "palemo-editor-defaults";
const FIRST_RUN_VERSION = "2";
const FIRST_RUN_PREFERENCES: readonly [string, string][] = [["ribbonCollapsed", "false"]];

function applyFirstRunDefaults() {
  if (localStorage.getItem(FIRST_RUN_KEY) === FIRST_RUN_VERSION) return;
  rewriteConfig(CONFIG_KEY, true, FIRST_RUN_PREFERENCES);
  localStorage.setItem(FIRST_RUN_KEY, FIRST_RUN_VERSION);
}

function silenceFontNoticeAndForgetRecentTitles() {
  try {
    rewriteConfig(CONFIG_KEY, true);
    applyFirstRunDefaults();
    rewriteConfig(`${CONFIG_KEY}.bak`, false);
  } catch {}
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

function isFromOwnEditorFrame(
  event: MessageEvent,
  frame: HTMLIFrameElement | null,
): frame is HTMLIFrameElement {
  return event.origin === window.location.origin && !!frame && event.source === frame.contentWindow;
}

function extensionOf(name: string): string {
  return /\.([a-z0-9]+)$/iu.exec(name)?.[1]?.toLowerCase() ?? "";
}

export function isWordDocumentName(name: string): boolean {
  const ext = extensionOf(name);
  return ext === "docx" || ext === "docm";
}

type WordcraftView = {
  documents?: { active?: boolean; path?: string | null }[];
};

export type WordcraftApi = {
  execute: (command: string, params?: unknown) => Promise<unknown>;
  uiInspect: (params?: unknown) => Promise<WordcraftView>;
};

const HIDDEN_RIBBON_TABS = ["Mailings", "Developer", "Citations", "Help"] as const;

const BUNDLED_DOCUMENT_FONT = "Inter";

const TITLE_BAR_PX = 32;

const TAB_ROW_BOTTOM_PX = 66;

const SHARE_HIT_PX = 24;

const SHARE_EVENTS = [
  "pointerdown",
  "pointerup",
  "mousedown",
  "mouseup",
  "click",
  "touchstart",
  "touchend",
] as const;

const NARROW_FRAME_PX = 768;

async function hideRibbonTabs(api: WordcraftApi) {
  for (const name of HIDDEN_RIBBON_TABS) {
    await api.execute("tools.customizeRibbon", { hide: name });
  }
}

async function hideRuler(api: WordcraftApi) {
  const view = (await api.execute("view.state")) as { ruler?: boolean } | null;
  if (view?.ruler) await api.execute("view.ruler");
}

function useShareRedirect(
  frameRef: RefObject<HTMLIFrameElement | null>,
  onShare: RefObject<(() => void) | undefined>,
) {
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    let inner: Window | null = null;
    let pressed = false;
    const point = (event: Event) => {
      if ("clientX" in event && typeof event.clientX === "number") {
        return { x: event.clientX, y: (event as MouseEvent).clientY };
      }
      const touch = (event as TouchEvent).changedTouches[0];
      return touch ? { x: touch.clientX, y: touch.clientY } : null;
    };
    const onShareButton = (event: Event) => {
      const at = point(event);
      if (!at || !inner || !onShare.current) return false;
      return (
        at.y >= TITLE_BAR_PX && at.y <= TAB_ROW_BOTTOM_PX && at.x >= inner.innerWidth - SHARE_HIT_PX
      );
    };
    const swallow = (event: Event) => {
      if (!onShareButton(event)) {
        if (event.type === "pointerdown") pressed = false;
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.type === "pointerdown") pressed = true;
      if (event.type === "pointerup" && pressed) {
        pressed = false;
        onShare.current?.();
      }
    };
    const detach = () => {
      for (const type of SHARE_EVENTS) inner?.removeEventListener(type, swallow, true);
      inner = null;
    };
    const attach = () => {
      const win = frame.contentWindow;
      if (!win || win === inner) return;
      detach();
      inner = win;
      for (const type of SHARE_EVENTS)
        win.addEventListener(type, swallow, { capture: true, passive: false });
    };
    frame.addEventListener("load", attach);
    if (
      frame.contentDocument?.readyState === "complete" &&
      frame.contentWindow?.location.href !== "about:blank"
    ) {
      attach();
    }
    return () => {
      frame.removeEventListener("load", attach);
      detach();
    };
  }, [frameRef, onShare]);
}

const OPEN_POLL_MS = 100;
const OPEN_WAIT_MS = 10_000;

async function waitForOpenedDocument(api: WordcraftApi, name: string) {
  const until = performance.now() + OPEN_WAIT_MS;
  while (performance.now() < until) {
    const view = await api.uiInspect().catch(() => null);
    if (view?.documents?.some((doc) => doc.active && doc.path === name)) return;
    await new Promise((done) => setTimeout(done, OPEN_POLL_MS));
  }
}

function viewingPassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function lockForViewing(api: WordcraftApi, name: string, narrow: boolean) {
  await waitForOpenedDocument(api, name);
  const state = (await api.execute("review.restrict", {
    mode: "readOnly",
    password: viewingPassword(),
  })) as { protection?: unknown } | null;
  if (state?.protection !== "readOnly") throw new Error("viewing lock failed");
  if (narrow) {
    await api.execute("view.webLayout").catch(() => undefined);
    await api.execute("view.zoom", { value: 100 }).catch(() => undefined);
  }
  await api.execute("view.focus", { value: true }).catch(() => undefined);
}

function useFrameLinks(
  frameRef: RefObject<HTMLIFrameElement | null>,
  onOpenLink: RefObject<((path: string) => void) | undefined>,
) {
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const patch = () => {
      const win = frame.contentWindow as (Window & { __palemoLinks?: boolean }) | null;
      if (!win || win.__palemoLinks || win.location.href === "about:blank") return;
      win.__palemoLinks = true;
      const original = win.open.bind(win);
      win.open = (url?: string | URL, target?: string, features?: string) => {
        const href = url === undefined ? "" : new URL(url, window.location.origin).href;
        const route = href ? appRouteOf(href) : null;
        if (route && onOpenLink.current) {
          onOpenLink.current(route);
          return null;
        }
        if (!/^https?:$/u.test(href ? new URL(href).protocol : "")) {
          return original(url, target, features);
        }
        return window.open(href, "_blank", "noopener,noreferrer");
      };
    };
    frame.addEventListener("load", patch);
    if (frame.contentDocument?.readyState === "complete") patch();
    return () => frame.removeEventListener("load", patch);
  }, [frameRef, onOpenLink]);
}

const LINK_CLICK_EVENTS = [
  "pointerdown",
  "pointermove",
  "pointerup",
  "mousedown",
  "mousemove",
  "mouseup",
  "click",
] as const;

function usePlainClickFollowsLinks(frameRef: RefObject<HTMLIFrameElement | null>, active: boolean) {
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || !active) return;
    let inner: Window | null = null;
    const followKey = /Mac|iPhone|iPad/u.test(navigator.platform) ? "metaKey" : "ctrlKey";
    const asLinkClick = (event: Event) => {
      const e = event as MouseEvent;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      Object.defineProperty(e, followKey, { get: () => true });
    };
    const detach = () => {
      for (const type of LINK_CLICK_EVENTS) inner?.removeEventListener(type, asLinkClick, true);
      inner = null;
    };
    const attach = () => {
      const win = frame.contentWindow;
      if (!win || win === inner) return;
      detach();
      inner = win;
      for (const type of LINK_CLICK_EVENTS) win.addEventListener(type, asLinkClick, true);
    };
    frame.addEventListener("load", attach);
    if (
      frame.contentDocument?.readyState === "complete" &&
      frame.contentWindow?.location.href !== "about:blank"
    ) {
      attach();
    }
    return () => {
      frame.removeEventListener("load", attach);
      detach();
    };
  }, [frameRef, active]);
}

async function prepareImportedDocument(
  api: WordcraftApi,
  name: string,
  language: string | undefined,
) {
  await waitForOpenedDocument(api, name);
  await api
    .execute("design.themeFonts", { heading: BUNDLED_DOCUMENT_FONT, body: BUNDLED_DOCUMENT_FONT })
    .catch(() => undefined);
  if (language) {
    await api
      .execute("review.language", { lang: language, scope: "document", default: true })
      .catch(() => undefined);
  }
}

function hostTheme(): "dark" | "light" {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

function useFrameTheme(frameRef: RefObject<HTMLIFrameElement | null>, active: boolean) {
  useEffect(() => {
    if (!active) return;
    let applied: string | null = null;
    const sync = () => {
      const theme = hostTheme();
      if (theme === applied) return;
      applied = theme;
      void frameApi(frameRef.current)
        ?.execute("view.interfaceTheme", { value: theme })
        .catch(() => undefined);
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [frameRef, active]);
}

function frameApi(frame: HTMLIFrameElement | null): WordcraftApi | undefined {
  const win = frame?.contentWindow as (Window & { wordcraft?: WordcraftApi }) | null | undefined;
  return win?.wordcraft;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])';

function focusNeighbour(from: HTMLElement, back: boolean) {
  const all = [...document.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => el === from || (el.getClientRects().length > 0 && !el.closest("[inert]")),
  );
  const at = all.indexOf(from);
  const next = all[back ? at - 1 : at + 1];
  if (next) next.focus();
  else from.blur();
}

function focusEditorCanvas(frame: HTMLIFrameElement | null) {
  const win = frame?.contentWindow;
  if (!frame || !win) return;
  frame.focus({ preventScroll: true });
  win.focus();
  const canvas = frame.contentDocument?.querySelector<HTMLElement>("canvas");
  if (canvas) {
    if (!canvas.hasAttribute("tabindex")) canvas.tabIndex = 0;
    canvas.focus({ preventScroll: true });
  }
}

const AUTOFOCUS_RETRY_MS = [0, 250, 750, 1500] as const;

function useFrameFocus(
  frameRef: RefObject<HTMLIFrameElement | null>,
  allowRef: RefObject<((ms: number) => void) | null>,
) {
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
    allowRef.current = allow;

    const onHostFocusIn = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement && event.target !== frame) lastHost = event.target;
    };
    const onHostKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Tab") allow(200);
    };
    const onHostBlur = () => {
      setTimeout(() => {
        if (document.activeElement !== frame || performance.now() < allowUntil) return;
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
      allowRef.current = null;
    };
  }, [frameRef, allowRef]);
}

const ACTIVITY_EVENTS = ["keydown", "input", "paste", "cut", "drop", "pointerup"] as const;

function useFrameActivity(
  frameRef: RefObject<HTMLIFrameElement | null>,
  onActivity: RefObject<(() => void) | undefined>,
) {
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    let inner: Window | null = null;
    const notify = () => onActivity.current?.();
    const detach = () => {
      for (const type of ACTIVITY_EVENTS) inner?.removeEventListener(type, notify, true);
      inner = null;
    };
    const attach = () => {
      const win = frame.contentWindow;
      if (!win || win === inner) return;
      detach();
      inner = win;
      for (const type of ACTIVITY_EVENTS) win.addEventListener(type, notify, true);
    };
    frame.addEventListener("load", attach);
    if (
      frame.contentDocument?.readyState === "complete" &&
      frame.contentWindow?.location.href !== "about:blank"
    ) {
      attach();
    }
    return () => {
      frame.removeEventListener("load", attach);
      detach();
    };
  }, [frameRef, onActivity]);
}

export type WordcraftSource = {
  name: string;
  bytes: ArrayBuffer | Uint8Array;
  docxName?: string | undefined;
  startInFirstSection?: boolean;
  language?: string | undefined;
};

export type SavedFile = { name: string; bytes: Blob };

export type DocumentOpenContext = { api: WordcraftApi; win: Window; source: WordcraftSource };

export interface WordcraftHandle {
  focus: () => void;
  undo: () => void;
  redo: () => void;
  requestSave: () => Promise<SavedFile>;
  exportPdf: (fileName: string) => Promise<void>;
  execute: (command: string, params?: unknown) => Promise<unknown>;
}

type Phase = "loading" | "ready" | "locking" | "open" | "failed";

const SAVE_TIMEOUT_MS = 20_000;

export class EditorSaveError extends Error {
  constructor() {
    super("editor save failed");
    this.name = "EditorSaveError";
  }
}

export function EditorCanvasSkeleton() {
  return (
    <div
      data-slot="editor-canvas-skeleton"
      className="absolute inset-0 grid grid-rows-[auto_minmax(0,1fr)] gap-3 bg-background p-4"
      aria-hidden="true"
    >
      <SkeletonBlock className="h-10 rounded-lg" />
      <SkeletonBlock className="min-h-64 rounded-lg" />
    </div>
  );
}

export function WordcraftEditor({
  source,
  author,
  readOnly = false,
  onSave,
  onDirtyChange,
  onFailed,
  onActivity,
  onShare,
  onOpenLink,
  onDocumentOpen,
  autoFocus = false,
  handleRef,
  className,
}: {
  source: WordcraftSource | null;
  author: string;
  readOnly?: boolean;
  onSave: (file: SavedFile) => void;
  onDirtyChange: (dirty: boolean) => void;
  onFailed?: (error: string) => void;
  onActivity?: () => void;
  onShare?: () => void;
  onOpenLink?: (path: string) => void;
  onDocumentOpen?: (context: DocumentOpenContext) => Promise<boolean>;
  autoFocus?: boolean;
  handleRef?: Ref<WordcraftHandle>;
  className?: string;
}) {
  const { t } = useLingui();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [frameSrc] = useState(() => {
    silenceFontNoticeAndForgetRecentTitles();
    return `/editor/?host=parent&author=${encodeURIComponent(author)}`;
  });
  const bridge = useRef({
    readOnly,
    converting: false,
    opened: false,
    docName: "Document.docx",
    importName: null as string | null,
    waiting: null as null | {
      resolve: (file: SavedFile) => void;
      reject: (error: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    },
  });
  const callbacks = useRef({ onSave, onDirtyChange, onFailed });
  const activity = useRef(onActivity);
  const share = useRef(onShare);
  const openLink = useRef(onOpenLink);
  const allowFocus = useRef<((ms: number) => void) | null>(null);
  useEffect(() => {
    callbacks.current = { onSave, onDirtyChange, onFailed };
    activity.current = onActivity;
    share.current = onShare;
    openLink.current = onOpenLink;
  });

  useEffect(() => () => silenceFontNoticeAndForgetRecentTitles(), []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const frame = frameRef.current;
      if (!isFromOwnEditorFrame(event, frame)) return;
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
          if (bridge.current.opened && !bridge.current.converting && !bridge.current.readOnly) {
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
          if (bridge.current.readOnly && isWordDocumentName(name)) break;
          if (isWordDocumentName(name)) bridge.current.importName = null;
          const waiting = bridge.current.waiting;
          if (waiting && isWordDocumentName(name)) {
            bridge.current.waiting = null;
            bridge.current.converting = false;
            clearTimeout(waiting.timer);
            waiting.resolve({ name, bytes: blob });
            break;
          }
          if (bridge.current.converting && isWordDocumentName(name)) {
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

  useFrameFocus(frameRef, allowFocus);
  useFrameActivity(frameRef, activity);
  useShareRedirect(frameRef, share);
  useFrameLinks(frameRef, openLink);
  usePlainClickFollowsLinks(frameRef, readOnly);
  useFrameTheme(frameRef, phase === "open");

  useEffect(() => {
    if (phase !== "ready" || !source || bridge.current.opened) return;
    const frame = frameRef.current;
    const win = frame?.contentWindow;
    if (!win) return;
    bridge.current.opened = true;
    bridge.current.docName = source.docxName ?? source.name;
    bridge.current.importName = source.docxName ? source.name : null;
    const bytesTheEditorMayDetach =
      source.bytes instanceof Uint8Array ? source.bytes.slice() : source.bytes.slice(0);
    win.postMessage(
      { type: "wordcraft:open", name: source.name, bytes: bytesTheEditorMayDetach },
      window.location.origin,
    );
    const api = frameApi(frame);
    void api?.execute("file.setAuthor", { name: author }).catch(() => undefined);
    if (api) void hideRibbonTabs(api).catch(() => undefined);
    if (api) {
      void waitForOpenedDocument(api, source.name)
        .then(() => hideRuler(api))
        .catch(() => undefined);
    }
    if (api && frame && frame.clientWidth < NARROW_FRAME_PX) {
      void api.execute("view.zoom", { value: "pageWidth" }).catch(() => undefined);
    }
    if (bridge.current.readOnly) {
      setPhase("locking");
      const failed = () => {
        setPhase("failed");
        callbacks.current.onFailed?.("locked");
      };
      if (!api) failed();
      else {
        const narrow = !!frame && frame.clientWidth < NARROW_FRAME_PX;
        void lockForViewing(api, source.name, narrow).then(() => setPhase("open"), failed);
      }
      return;
    }
    void api?.execute("view.focus", { value: false }).catch(() => undefined);
    if (source.startInFirstSection && api) {
      void api
        .execute("caret.docStart")
        .then(() => api.execute("caret.paraDown"))
        .catch(() => undefined);
    }
    const opening = api && onDocumentOpen ? onDocumentOpen : null;
    if (source.docxName && api) {
      bridge.current.converting = true;
      void prepareImportedDocument(api, source.name, source.language)
        .then(() => opening?.({ api, win, source }).catch(() => false))
        .then(() => api.execute("file.saveAs", { path: source.docxName }))
        .catch(() => {
          bridge.current.converting = false;
        });
    } else if (api && opening) {
      bridge.current.converting = true;
      void opening({ api, win, source })
        .catch(() => false)
        .then((changed) => {
          if (changed) return api.execute("file.saveAs", { path: bridge.current.docName });
          bridge.current.converting = false;
          return undefined;
        })
        .catch(() => {
          bridge.current.converting = false;
        });
    }
    setPhase("open");
    if (autoFocus && frame) {
      allowFocus.current?.(2500);
      for (const ms of AUTOFOCUS_RETRY_MS) {
        setTimeout(() => {
          const active = document.activeElement;
          if (active && active !== document.body && active !== frame) return;
          focusEditorCanvas(frame);
        }, ms);
      }
    }
  }, [phase, source, author, autoFocus, onDocumentOpen]);

  useEffect(() => {
    if (phase !== "open" || !bridge.current.readOnly || !autoFocus) return;
    allowFocus.current?.(1500);
    focusEditorCanvas(frameRef.current);
  }, [phase, autoFocus]);

  const runAndRefocus = (command: string) => {
    const api = frameApi(frameRef.current);
    if (!api || !bridge.current.opened) return;
    allowFocus.current?.(1500);
    focusEditorCanvas(frameRef.current);
    void api.execute(command).catch(() => undefined);
  };

  useImperativeHandle(handleRef, () => ({
    focus: () => {
      allowFocus.current?.(1500);
      focusEditorCanvas(frameRef.current);
    },
    undo: () => runAndRefocus("edit.undo"),
    redo: () => runAndRefocus("edit.redo"),
    exportPdf: async (fileName: string) => {
      const api = frameApi(frameRef.current);
      if (!api || !bridge.current.opened) throw new Error("editor not ready");
      await api.execute("file.exportPdf", { path: fileName });
    },
    execute: async (command: string, params?: unknown) => {
      const api = frameApi(frameRef.current);
      if (!api || !bridge.current.opened) throw new Error("editor not ready");
      return api.execute(command, params);
    },
    requestSave: () =>
      new Promise<SavedFile>((resolve, reject) => {
        const api = frameApi(frameRef.current);
        if (!api || !bridge.current.opened || bridge.current.readOnly) {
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
      data-slot="wordcraft-editor"
      data-phase={phase}
      data-read-only={readOnly || undefined}
      className={cn(
        "relative h-[calc(100dvh-12rem)] min-h-[32rem] w-full overflow-hidden rounded-xl border bg-muted",
        className,
      )}
    >
      <iframe
        ref={frameRef}
        src={frameSrc}
        title={t`Document editor`}
        lang="en"
        allow="clipboard-read; clipboard-write; fullscreen"
        className="absolute inset-x-0 top-[-32px] h-[calc(100%+32px)] w-full border-0"
      />
      {readOnly ? null : (
        <div
          aria-hidden="true"
          data-slot="wordcraft-file-tab-cover"
          className="absolute top-0 left-0 h-8 w-12 bg-[#f0f0f0] dark:bg-[#1f1f1f]"
        />
      )}
      {phase === "loading" || phase === "locking" || (phase === "ready" && !source) ? (
        <EditorCanvasSkeleton />
      ) : null}
      {phase === "loading" || phase === "locking" || (phase === "ready" && !source) ? (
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
