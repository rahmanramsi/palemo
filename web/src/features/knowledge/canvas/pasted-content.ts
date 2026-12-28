import { linkAddress } from "@/features/knowledge/canvas/document-model";
import type { CanvasElement } from "@/features/knowledge/canvas/editor-library";

const HEADING_LEVELS = ["first", "second", "third", "fourth", "fifth", "sixth"];
const BLOCKS = /^(?:P|DIV|H[1-6]|LI|UL|OL|TABLE|TR|BLOCKQUOTE|PRE|SECTION|ARTICLE)$/;
const IGNORED =
  /^(?:SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TEMPLATE|NOSCRIPT|SVG|MATH|HEAD|TITLE|META|LINK)$/i;
const MAX_NODES = 50_000;

type Marks = { bold?: true; italic?: true; underline?: true; strikeout?: true };

function marksOf(node: Element, marks: Marks): Marks {
  const tag = node.tagName;
  if (tag === "B" || tag === "STRONG") return { ...marks, bold: true };
  if (tag === "I" || tag === "EM") return { ...marks, italic: true };
  if (tag === "U") return { ...marks, underline: true };
  if (tag === "S" || tag === "DEL") return { ...marks, strikeout: true };
  return marks;
}

function withoutControls(text: string): string {
  return text.replace(/[^\P{Cc}\t\n\v\f\r]/gu, "");
}

class PasteReader {
  readonly elements: CanvasElement[] = [];
  private visited = 0;
  private atLineStart = true;

  private breakLine() {
    if (this.atLineStart) return;
    this.elements.push({ value: "\n" });
    this.atLineStart = true;
  }

  private inline(node: Node, marks: Marks): CanvasElement[] {
    const reader = new PasteReader();
    for (const child of node.childNodes) reader.read(child, marks);
    return reader.elements.filter((element) => element.value !== "\n");
  }

  private container(element: CanvasElement) {
    if (!element.valueList?.length) return;
    this.breakLine();
    this.elements.push(element);
    this.atLineStart = false;
    this.breakLine();
  }

  private list(node: Element, marks: Marks) {
    const items = [...node.children].filter((child) => child.tagName === "LI");
    const valueList = items.flatMap((item, index) => [
      ...(index > 0 ? [{ value: "\n" }] : []),
      ...this.inline(item, marks),
    ]);
    const ordered = node.tagName === "OL";
    this.container({
      type: "list",
      value: "",
      listType: ordered ? "ol" : "ul",
      listStyle: ordered ? "decimal" : "disc",
      valueList,
    });
  }

  read(node: Node, marks: Marks = {}) {
    if (++this.visited > MAX_NODES) return;
    if (node.nodeType === Node.TEXT_NODE) {
      const value = withoutControls(node.textContent ?? "").replace(/[\s\u200b]+/g, " ");
      if (value === "" || (value === " " && this.atLineStart)) return;
      this.elements.push({ value, ...marks });
      this.atLineStart = false;
      return;
    }
    if (!(node instanceof Element) || IGNORED.test(node.tagName)) return;
    const tag = node.tagName;
    if (tag === "BR") {
      this.atLineStart = false;
      return this.breakLine();
    }
    if (tag === "UL" || tag === "OL") return this.list(node, marks);
    if (/^H[1-6]$/.test(tag)) {
      return this.container({
        type: "title",
        value: "",
        level: HEADING_LEVELS[Number(tag[1]) - 1],
        valueList: this.inline(node, marks),
      });
    }
    const url = tag === "A" ? linkAddress(node.getAttribute("href") ?? "") : null;
    if (url) {
      const valueList = this.inline(node, marks);
      if (valueList.length) this.elements.push({ type: "hyperlink", value: "", url, valueList });
      this.atLineStart = false;
      return;
    }
    const block = BLOCKS.test(tag);
    if (block) this.breakLine();
    for (const child of node.childNodes) this.read(child, marksOf(node, marks));
    if (tag === "TD" || tag === "TH") this.elements.push({ value: " " });
    if (block) this.breakLine();
  }
}

export function pastedElements(html: string, text: string): CanvasElement[] {
  if (html.trim() === "") {
    const value = withoutControls(text).replace(/\r\n?/g, "\n");
    return value === "" ? [] : [{ value }];
  }
  const reader = new PasteReader();
  reader.read(new DOMParser().parseFromString(html, "text/html").body);
  return reader.elements;
}
