import { Fragment, type Node, type Schema } from "@tiptap/pm/model";

import { cleanAlt, pictureSize } from "@/features/knowledge/document/editor/canonical";
import {
  cssOf,
  HELD_STYLE,
  isHidden,
  lookOf,
  marksOf,
  pixels,
  plainLook,
  type Css,
  type Look,
} from "@/features/knowledge/document/editor/pasted-look";
import { numberingFor, numberingOf } from "@/features/knowledge/document/editor/pasted-numbering";
import { readTable } from "@/features/knowledge/document/editor/pasted-table";
import { isTakeableSource, localSource } from "@/features/knowledge/document/editor/picture-node";
import { flatTable } from "@/features/knowledge/document/editor/table-flat";
import { rebuildWordLists } from "@/shared/editor/pasted-html";

const IGNORED =
  /^(?:SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TEMPLATE|NOSCRIPT|SVG|MATH|HEAD|TITLE|META|LINK|INPUT|BUTTON|SELECT|TEXTAREA|VIDEO|AUDIO|CANVAS)$/i;
const BLOCKS =
  /^(?:P|DIV|SECTION|ARTICLE|HEADER|FOOTER|MAIN|ASIDE|NAV|ADDRESS|FIGURE|FIGCAPTION|DL|DT|DD|DETAILS|SUMMARY|CENTER|FORM|FIELDSET|LI|TR|TD|TH|TBODY|THEAD|TFOOT)$/;
const DEEPEST_LIST = 9;
const DEEPEST_QUOTE = 5;

type Line = { type: "paragraph" } | { type: "heading"; level: number };
type Place = { takesTables: boolean; lists: number; quotes: number };
export type PastedNotes = { lostPictures: number; isTooBig: boolean };

function headingLevel(element: Element, css: Css): number | null {
  const tag = /^H([1-6])$/.exec(element.tagName)?.[1];
  if (tag) return Number(tag);
  if (element.tagName !== "P") return null;
  if (/\bMsoTitle\b/.test(element.getAttribute("class") ?? "")) return 1;
  const outline = Number(css.get("mso-outline-level"));
  return outline >= 1 && outline <= 6 ? outline : null;
}

class Reader {
  private readonly blocks: Node[] = [];
  private inline: Node[] = [];
  private line: Line = { type: "paragraph" };
  private align: Look["align"] = null;
  private endsWithSpace = true;

  constructor(
    private readonly schema: Schema,
    private readonly place: Place,
    private readonly notes: PastedNotes,
  ) {}

  private inner(change: Partial<Place>): Reader {
    return new Reader(this.schema, { ...this.place, ...change }, this.notes);
  }

  private flush(keepEmpty = false) {
    const last = this.inline.at(-1);
    if (last?.type.name === "hardBreak") this.inline.pop();
    else if (last?.isText && this.endsWithSpace) {
      const text = (last.text ?? "").replace(/ +$/, "");
      this.inline.pop();
      if (text !== "") this.inline.push(this.schema.text(text, last.marks));
    }
    const hasOnlyBlankText = this.inline.every(
      (node) => node.isText && !/[^\s\u00a0]/.test(node.text ?? ""),
    );
    const content = hasOnlyBlankText ? [] : this.inline;
    if (content.length > 0 || keepEmpty) {
      const attrs = {
        ...(this.line.type === "heading" ? { level: this.line.level } : {}),
        textAlign: this.align,
      };
      this.blocks.push(this.schema.node(this.line.type, attrs, Fragment.fromArray(content)));
    }
    this.inline = [];
    this.endsWithSpace = true;
  }

  private text(value: string, look: Look) {
    let text = value
      .replace(/\r\n?|\n/g, " ")
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b\ufeff]/g, "");
    if (!look.keepsSpaces) {
      text = text.replace(/[ \t]+/g, " ");
      if (this.endsWithSpace) text = text.replace(/^ /, "");
    }
    if (text === "") return;
    this.align = look.align;
    this.inline.push(
      this.schema.text(text, marksOf(this.schema, look, this.line.type === "heading")),
    );
    this.endsWithSpace = !look.keepsSpaces && text.endsWith(" ");
  }

  private lineBreak(css: Css) {
    if (css.has("page-break-before")) return;
    if (this.inline.length === 0) return this.flush(true);
    const type = this.schema.nodes["hardBreak"];
    if (type) this.inline.push(type.create());
    this.endsWithSpace = true;
  }

  private picture(element: Element, css: Css) {
    if (element.getAttribute("role") === "presentation") return;
    const source = localSource(
      element.getAttribute("src") ?? "",
      globalThis.location?.origin ?? "",
    );
    if (!isTakeableSource(source)) {
      this.notes.lostPictures++;
      return;
    }
    const size = pictureSize(
      pixels(css.get("width")) ?? pixels(element.getAttribute("width")),
      pixels(css.get("height")) ?? pixels(element.getAttribute("height")),
    );
    this.flush();
    this.blocks.push(
      this.schema.node("image", { source, alt: cleanAlt(element.getAttribute("alt")), ...size }),
    );
  }

  private item(blocks: Node[]): Node {
    const [first, ...rest] = blocks;
    const { paragraph } = this.schema.nodes;
    if (!paragraph) return this.schema.node("listItem", null, blocks);
    const opening = first?.isTextblock ? paragraph.create(null, first.content) : paragraph.create();
    const others = first?.isTextblock ? rest : blocks;
    return this.schema.node("listItem", null, [opening, ...others]);
  }

  private list(element: Element, look: Look) {
    const items: Node[][] = [];
    for (const child of element.childNodes) {
      const isList = child.nodeType === 1 && /^[UO]L$/.test((child as Element).tagName);
      const reader = this.inner({ takesTables: false, lists: this.place.lists + 1 });
      const childLook =
        child.nodeType === 1 ? lookOf(child as Element, cssOf(child as Element), look) : look;
      if (isList) reader.read(child, look);
      else if (child.nodeType === 1) reader.children(child, { ...childLook, align: null });
      else reader.read(child, look);
      reader.flush();
      if (isList && items.length > 0) items.at(-1)?.push(...reader.blocks);
      else if (reader.blocks.length > 0 || (child as Element).tagName === "LI") {
        items.push(reader.blocks);
      }
    }
    if (items.length === 0) return;
    if (this.place.lists >= DEEPEST_LIST) {
      this.blocks.push(...items.flat());
      return;
    }
    const isOrdered = element.tagName === "OL";
    const start = Number.parseInt(element.getAttribute("start") ?? "1", 10);
    const attrs = isOrdered
      ? { start: start >= 0 && start < 1e9 ? start : 1, numbering: numberingFor(element) }
      : null;
    this.blocks.push(
      this.schema.node(
        isOrdered ? "orderedList" : "bulletList",
        attrs,
        items.map((blocks) => this.item(blocks)),
      ),
    );
  }

  private quote(element: Element, look: Look) {
    const isTooDeep = this.place.quotes >= DEEPEST_QUOTE;
    const reader = this.inner({ takesTables: false, quotes: this.place.quotes + 1 });
    reader.children(element, look);
    reader.flush();
    if (isTooDeep) this.blocks.push(...reader.blocks);
    else if (reader.blocks.length > 0) {
      this.blocks.push(this.schema.node("blockquote", null, reader.blocks));
    }
  }

  private code(element: Element) {
    const text = (element.textContent ?? "").replace(/\r\n?/g, "\n").replace(/\n$/, "");
    this.blocks.push(
      this.schema.node("codeBlock", null, text === "" ? [] : [this.schema.text(text)]),
    );
  }

  private table(element: Element, look: Look) {
    const { table, isTooBig } = readTable(this.schema, element, (cell) => {
      const reader = this.inner({ takesTables: false, lists: 0, quotes: 0 });
      reader.children(cell, lookOf(cell, cssOf(cell), { ...look, align: null, fill: null }));
      reader.flush();
      return reader.blocks.length > 0 ? reader.blocks : [this.schema.node("paragraph")];
    });
    this.notes.isTooBig ||= isTooBig;
    if (table) this.blocks.push(...(this.place.takesTables ? [table] : flatTable(table)));
  }

  finish(): Node[] {
    this.flush();
    return this.blocks;
  }

  children(parent: globalThis.Node, look: Look) {
    for (const child of parent.childNodes) this.read(child, look);
  }

  read(node: globalThis.Node, now: Look) {
    if (node.nodeType === 3) return this.text(node.textContent ?? "", now);
    if (node.nodeType !== 1) return;
    const element = node as Element;
    const tag = element.tagName;
    const css = cssOf(element);
    if (IGNORED.test(tag) || isHidden(css)) return;
    if (tag === "BR") return this.lineBreak(css);
    if (tag === "IMG") return this.picture(element, css);
    if (css.has("mso-tab-count")) return this.text("\t", { ...now, keepsSpaces: true });
    const look = lookOf(element, css, now);
    const containers: Record<string, () => void> = {
      UL: () => this.list(element, look),
      OL: () => this.list(element, look),
      BLOCKQUOTE: () => this.quote(element, look),
      PRE: () => this.code(element),
      TABLE: () => this.table(element, look),
      HR: () => this.blocks.push(this.schema.node("horizontalRule")),
    };
    const container = containers[tag];
    if (container) {
      this.flush();
      return container();
    }
    const level = headingLevel(element, css);
    if (level === null && !BLOCKS.test(tag)) return this.children(element, look);
    this.flush();
    const before = this.line;
    if (level !== null) this.line = { type: "heading", level };
    const blocksBefore = this.blocks.length;
    this.align = look.align;
    this.children(element, look);
    const isEmptyParagraph = tag === "P" && this.blocks.length === blocksBefore;
    this.flush(isEmptyParagraph);
    this.line = before;
  }
}

export type PastedDocument = PastedNotes & { content: Fragment };

export function readPasted(schema: Schema, root: Element, takesTables: boolean): PastedDocument {
  const page = root.ownerDocument;
  rebuildWordLists(root, page, {
    keepsListsApart: true,
    styleAttribute: root.querySelector(`[${HELD_STYLE}]`) ? HELD_STYLE : "style",
    style: (list, marker) => {
      const found = numberingOf(marker);
      if (!found || list.tagName !== "OL") return;
      list.setAttribute("data-numbering", found.numbering);
      if (found.start !== 1) list.setAttribute("start", String(found.start));
    },
  });
  const notes: PastedNotes = { lostPictures: 0, isTooBig: false };
  const reader = new Reader(schema, { takesTables, lists: 0, quotes: 0 }, notes);
  reader.children(root, plainLook);
  return { ...notes, content: Fragment.fromArray(reader.finish()) };
}
