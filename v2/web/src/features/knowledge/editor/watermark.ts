import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useCallback, useEffect, useRef, type RefObject } from "react";

import type {
  DocumentOpenContext,
  WordcraftHandle,
} from "@/features/knowledge/components/wordcraft-editor";
import { rewriteParts, someParts } from "@/features/knowledge/editor/docx-package";
import { DRAFT_WATERMARK } from "@/features/knowledge/labels";

export const DRAFT_WATERMARK_TEXTS = ["DRAFT", "DRAF"] as const;

const WATERMARK_SHAPE = "PowerPlusWaterMarkObject";
const HEADER_PART = /^word\/header\d*\.xml$/u;
const WATERMARK_RUN = /<w:r(?:\s[^>]*)?>(?:(?!<\/w:r>)[\s\S])*?<\/w:r>/gu;

function isHeader(name: string): boolean {
  return HEADER_PART.test(name);
}

function isDraftWatermarkRun(run: string): boolean {
  if (!run.includes(WATERMARK_SHAPE)) return false;
  const text = /<v:textpath\b[^>]*\bstring="([^"]*)"/u.exec(run)?.[1];
  return text !== undefined && (DRAFT_WATERMARK_TEXTS as readonly string[]).includes(text);
}

export function removeDraftWatermarkRuns(xml: string): string {
  return xml.replace(WATERMARK_RUN, (run) => (isDraftWatermarkRun(run) ? "" : run));
}

function toBytes(source: ArrayBuffer | Uint8Array): Uint8Array {
  return source instanceof Uint8Array ? source : new Uint8Array(source);
}

export async function hasAnyWatermark(source: ArrayBuffer | Uint8Array): Promise<boolean> {
  return someParts(toBytes(source), isHeader, (xml) => xml.includes(WATERMARK_SHAPE));
}

export async function withoutDraftWatermark(file: Blob): Promise<Blob> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const cleaned = await rewriteParts(bytes, isHeader, (_name, xml) =>
    removeDraftWatermarkRuns(xml),
  );
  if (!cleaned || cleaned === bytes) return file;
  const copy = new Uint8Array(cleaned.byteLength);
  copy.set(cleaned);
  return new Blob([copy], { type: file.type });
}

function isWordSource(name: string): boolean {
  return /\.(docx|docm)$/iu.test(name);
}

export function useDraftWatermark(draft: boolean, editorRef: RefObject<WordcraftHandle | null>) {
  const { i18n } = useLinguiRuntime();
  const text = i18n._(DRAFT_WATERMARK);
  const state = useRef({ applied: false, shown: false, draft, text });

  useEffect(() => {
    state.current.draft = draft;
    state.current.text = text;
    if (!state.current.applied) return;
    const editor = editorRef.current;
    if (!editor) return;
    if (!draft && state.current.shown) {
      state.current.shown = false;
      void editor.execute("design.watermark", { remove: true }).catch(() => undefined);
    } else if (draft && !state.current.shown) {
      state.current.shown = true;
      void editor.execute("design.watermark", { text, diagonal: true }).catch(() => undefined);
    }
  }, [draft, text, editorRef]);

  const onDocumentOpen = useCallback(async ({ api, source }: DocumentOpenContext) => {
    const current = state.current;
    if (!current.draft) return false;
    if (isWordSource(source.name) && (await hasAnyWatermark(source.bytes))) return false;
    await api.execute("design.watermark", { text: current.text, diagonal: true });
    current.applied = true;
    current.shown = true;
    return true;
  }, []);

  const prepareUpload = useCallback(
    (file: Blob) => (state.current.applied ? withoutDraftWatermark(file) : Promise.resolve(file)),
    [],
  );

  return { onDocumentOpen, prepareUpload };
}
