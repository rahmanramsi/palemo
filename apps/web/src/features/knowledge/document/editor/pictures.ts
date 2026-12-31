import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";

import { toast } from "@/components/ui/toast-manager";
import { pictureSize } from "@/features/knowledge/document/editor/canonical";
import { insertBlocks, lineAfter } from "@/features/knowledge/document/editor/insert-blocks";
import type { PictureStore } from "@/features/knowledge/document/editor/picture-node";
import type { AddedPicture } from "@/features/knowledge/document/editor/types";
import { showErrorToast } from "@/shared/async/action-error-toast";

export const PICTURE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;
const MOST_UPLOADS_AT_ONCE = 2;
const extension = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

type Upload = (file: File) => Promise<AddedPicture>;
type PictureType = (typeof PICTURE_TYPES)[number];

const isPictureType = (type: string): type is PictureType =>
  (PICTURE_TYPES as readonly string[]).includes(type);

class Unusable extends Error {}

function named(blob: Blob): File {
  const type = blob.type.split(";")[0]?.toLowerCase() ?? "";
  if (!isPictureType(type)) throw new Unusable();
  return blob instanceof File ? blob : new File([blob], `picture.${extension[type]}`, { type });
}

function fromDataAddress(source: string): Blob {
  const comma = source.indexOf(",");
  const [type = "", ...rest] = source.slice(5, comma).split(";");
  const body = source.slice(comma + 1);
  if (!rest.includes("base64")) return new Blob([decodeURIComponent(body)], { type });
  const bytes = Uint8Array.from(atob(body.replace(/\s+/g, "")), (char) => char.charCodeAt(0));
  return new Blob([bytes], { type: type === "image/jpg" ? "image/jpeg" : type });
}

async function sizeOf(file: File): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const { width, height } = bitmap;
  bitmap.close();
  return { width, height };
}

export class Pictures implements PictureStore {
  private editor: Editor | null = null;
  private files = new Map<string, File>();
  private done = new Map<string, AddedPicture | null>();
  private waiting: string[] = [];
  private running = new Set<string>();
  private lastFile = 0;
  private failures = 0;
  private settled = new Set<() => void>();

  constructor(
    readonly i18n: () => I18n,
    private readonly upload: () => Upload | undefined,
  ) {}

  attach(editor: Editor | null) {
    this.editor = editor;
    editor?.on("destroy", () => this.announce());
  }

  private announce() {
    [...this.settled].forEach((check) => check());
  }

  whenSettled(): Promise<boolean> {
    const failuresBefore = this.failures;
    return new Promise((resolve) => {
      const check = () => {
        const { editor } = this;
        const isOpen = editor !== null && !editor.isDestroyed;
        if (isOpen && hasWaitingPictures(editor)) return;
        this.settled.delete(check);
        resolve(isOpen && this.failures === failuresBefore);
      };
      this.settled.add(check);
      check();
    });
  }

  get canAdd(): boolean {
    return this.upload() !== undefined;
  }

  hold(file: File): string {
    const source = `file:${++this.lastFile}`;
    this.files.set(source, file);
    return source;
  }

  begin(source: string) {
    if (this.running.has(source) || this.waiting.includes(source)) return;
    if (this.done.has(source)) {
      queueMicrotask(() => {
        this.settle(source);
        this.announce();
      });
      return;
    }
    this.waiting.push(source);
    queueMicrotask(() => this.next());
  }

  private next() {
    while (this.running.size < MOST_UPLOADS_AT_ONCE) {
      const source = this.waiting.shift();
      if (source === undefined) return;
      this.running.add(source);
      void this.take(source).finally(() => {
        this.running.delete(source);
        this.settle(source);
        this.announce();
        this.next();
      });
    }
  }

  private async read(source: string): Promise<File> {
    const held = this.files.get(source);
    if (held) return named(held);
    if (source.startsWith("data:")) return named(fromDataAddress(source));
    if (!source.startsWith("/")) throw new Unusable();
    const response = await fetch(source, { credentials: "same-origin" });
    if (!response.ok) throw new Unusable();
    return named(await response.blob());
  }

  private async take(source: string) {
    const upload = this.upload();
    let isRead = false;
    try {
      if (!upload) throw new Unusable();
      const file = await this.read(source);
      const size = await sizeOf(file);
      isRead = true;
      const added = await upload(file);
      this.done.set(source, { ...size, ...added });
    } catch (error) {
      this.done.set(source, null);
      this.failures++;
      const i18n = this.i18n();
      if (isRead) showErrorToast(i18n, error);
      else toast.add({ type: "error", title: i18n._(msg`Picture can’t be read`) });
    }
    this.files.delete(source);
  }

  private settle(source: string) {
    const editor = this.editor;
    if (!editor || editor.isDestroyed) return;
    const found: { pos: number; node: Node }[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "image" && node.attrs["source"] === source) found.push({ pos, node });
      return !node.isTextblock;
    });
    if (found.length === 0) return;
    const added = this.done.get(source) ?? null;
    const tr = editor.state.tr.setMeta("addToHistory", false);
    for (const { pos, node } of found.toReversed()) {
      if (added) {
        const size =
          pictureSize(node.attrs["width"], node.attrs["height"]) ??
          pictureSize(added.width, added.height);
        tr.setNodeMarkup(pos, null, { ...node.attrs, ...size, name: added.name, source: null });
        continue;
      }
      const $pos = tr.doc.resolve(pos);
      const paragraph = editor.schema.nodes["paragraph"]?.create();
      if ($pos.parent.childCount > 1 || !paragraph) tr.delete(pos, pos + node.nodeSize);
      else tr.replaceWith(pos, pos + node.nodeSize, paragraph);
    }
    editor.view.dispatch(tr);
  }
}

export function hasWaitingPictures(editor: Editor): boolean {
  let found = false;
  editor.state.doc.descendants((node) => {
    found ||= node.type.name === "image" && node.attrs["name"] === null;
    return !found && !node.isTextblock;
  });
  return found;
}

const stores = new WeakMap<Editor, Pictures>();

export function attachPictures(editor: Editor, pictures: Pictures) {
  stores.set(editor, pictures);
  pictures.attach(editor);
}

export const canAddPictures = (editor: Editor): boolean => stores.get(editor)?.canAdd === true;

export function insertPictures(editor: Editor, files: readonly File[], at?: number) {
  const pictures = stores.get(editor);
  if (!pictures?.canAdd || editor.isDestroyed || !editor.isEditable) return;
  const usable = files.filter((file) => isPictureType(file.type));
  if (usable.length < files.length) {
    const i18n = pictures.i18n();
    toast.add({ type: "error", title: i18n._(msg`Use a PNG, JPEG, GIF or WebP picture`) });
  }
  if (usable.length === 0) return;
  const nodes = usable.map((file) => editor.schema.node("image", { source: pictures.hold(file) }));
  const { tr } = editor.state;
  const start = insertBlocks(tr, nodes, at === undefined ? {} : { at });
  lineAfter(tr, start + nodes.length);
  editor.view.dispatch(tr.scrollIntoView());
}

export const whenPicturesSettled = (editor: Editor): Promise<boolean> =>
  stores.get(editor)?.whenSettled() ?? Promise.resolve(!hasWaitingPictures(editor));
