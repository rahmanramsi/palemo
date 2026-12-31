import { Fragment, Slice, type Node, type ResolvedPos, type Schema } from "@tiptap/pm/model";
import type { EditorProps } from "@tiptap/pm/view";

import { filesIn, type FileHandler } from "@/shared/editor/files";
import { openMarkdown } from "@/shared/editor/from-markdown";
import { pastedHtml } from "@/shared/editor/pasted-html";

const outerSpace = /^([ \t]*)([\s\S]*?)([ \t]*)$/;

function withSpace(node: Node, space: string, side: "start" | "end"): Node {
  if (space === "" || node.type.name !== "paragraph") return node;
  const text = Fragment.from(node.type.schema.text(space));
  return node.copy(side === "start" ? text.append(node.content) : node.content.append(text));
}

export function textBlocks(schema: Schema, text: string, plain: boolean): Node[] {
  const [, before = "", core = "", after = ""] = outerSpace.exec(text) ?? [];
  const isOneLine = !/[\r\n]/.test(text);
  const parsed = plain || core === "" ? null : openMarkdown(schema, isOneLine ? core : text);
  if (!parsed) {
    return text
      .split(/\r\n?|\n/)
      .map((line) => schema.node("paragraph", null, line === "" ? [] : [schema.text(line)]));
  }
  const blocks = Array.from({ length: parsed.doc.childCount }, (_, i) => parsed.doc.child(i));
  const last = blocks.length - 1;
  return blocks.map((block, i) => {
    const started = i === 0 ? withSpace(block, before, "start") : block;
    return i === last ? withSpace(started, after, "end") : started;
  });
}

function openDepth(block: Node | null, maxOpen: number, $context: ResolvedPos): number {
  if (!block) return 0;
  if (block.type.name === "paragraph") return 1;
  const isInSameList = Array.from({ length: $context.depth }, (_, i) => $context.node(i + 1)).some(
    (parent) => parent.type === block.type && parent.type.name.endsWith("List"),
  );
  return isInSameList ? maxOpen : 0;
}

export function textSlice(blocks: readonly Node[], $context: ResolvedPos): Slice {
  const emptyParagraph = $context.doc.type.schema.nodes["paragraph"]?.create();
  const endsWithRule = blocks.at(-1)?.type.name === "horizontalRule";
  const content = Fragment.from(
    endsWithRule && emptyParagraph ? [...blocks, emptyParagraph] : [...blocks],
  );
  const { openStart, openEnd } = Slice.maxOpen(content);
  return new Slice(
    content,
    openDepth(content.firstChild, openStart, $context),
    openDepth(content.lastChild, openEnd, $context),
  );
}

export function clipboardProps(onFiles: () => FileHandler | undefined): EditorProps {
  let pastedText: Slice | null = null;
  return {
    handlePaste: (_view, event) => {
      const files = onFiles() ? filesIn(event.clipboardData) : [];
      if (files.length > 0) onFiles()?.(files, "paste");
      return files.length > 0;
    },
    handleDrop: (_view, event, _slice, moved) => {
      const files = onFiles() && !moved ? filesIn(event.dataTransfer) : [];
      if (files.length > 0) onFiles()?.(files, "drop");
      return files.length > 0;
    },
    clipboardTextParser: (text, $context, plain, view) => {
      pastedText = textSlice(textBlocks(view.state.schema, text, plain), $context);
      return pastedText;
    },
    transformPasted: (slice) => {
      const fromText = pastedText;
      pastedText = null;
      return fromText ?? slice;
    },
    transformPastedHTML: pastedHtml,
  };
}
