const wordList = /mso-list:\s*(?!ignore|none)[^;"']*?level(\d+)/i;
const wordMarker = (attribute: string) => `[${attribute}*='mso-list'][${attribute}*='gnore']`;
const orderedMarker = /^\s*\(?([0-9]+|[a-z]+)[.)]/i;
const blockTags =
  "address, article, blockquote, dd, div, dl, dt, h1, h2, h3, h4, h5, h6, li, ol, p, pre, section, table, tbody, td, tfoot, th, thead, tr, ul";
const cellSeparator = " | ";
const startsInsideTable = /^(?:\s*<meta[^>]*>)*\s*<(?:tr|td|th|tbody|thead|colgroup)\b/i;

type OpenList = { level: number; list: HTMLElement; item: HTMLElement };

function markerOf(paragraph: Element, styleAttribute: string): string {
  const markers = [...paragraph.querySelectorAll(wordMarker(styleAttribute))];
  const text = markers.map((marker) => marker.textContent).join("");
  markers.forEach((marker) => marker.remove());
  return text;
}

const wordListName = /mso-list:\s*(\S+)/i;

export type WordListOptions = {
  style?: (list: HTMLElement, marker: string) => void;
  keepsListsApart?: boolean;
  styleAttribute?: string;
};

function newList(marker: string, page: Document, style: WordListOptions["style"]): HTMLElement {
  const ordered = orderedMarker.exec(marker)?.[1];
  const list = page.createElement(ordered === undefined ? "ul" : "ol");
  const start = Number(ordered);
  if (Number.isInteger(start) && start !== 1) list.setAttribute("start", String(start));
  style?.(list, marker);
  return list;
}

export function rebuildWordLists(
  root: ParentNode,
  page: Document,
  { style, keepsListsApart = false, styleAttribute = "style" }: WordListOptions = {},
) {
  let open: OpenList[] = [];
  let openName: string | undefined;
  let previous: Element | null = null;
  for (const paragraph of root.querySelectorAll(`p[${styleAttribute}*='mso-list']`)) {
    const look = paragraph.getAttribute(styleAttribute) ?? "";
    const level = Number(wordList.exec(look)?.[1]);
    if (!level) continue;
    const first = open[0]?.list;
    if (!first || first !== previous || paragraph.previousElementSibling !== first) open = [];
    const name = wordListName.exec(look)?.[1];
    if (keepsListsApart && level === 1 && name !== openName) open = [];
    if (open.length === 0) openName = name;
    const marker = markerOf(paragraph, styleAttribute);
    while (open.length > 1 && (open.at(-1)?.level ?? 0) > level) open.pop();
    const item = page.createElement("li");
    item.append(...paragraph.childNodes);
    const parent = open.at(-1);
    if (parent && parent.level >= level) {
      parent.list.append(item);
      parent.item = item;
      paragraph.remove();
    } else {
      const list = newList(marker, page, style);
      list.append(item);
      if (parent) {
        parent.item.append(list);
        paragraph.remove();
      } else {
        paragraph.replaceWith(list);
      }
      open.push({ level, list, item });
    }
    previous = open[0]?.list ?? null;
  }
}

function flattenCell(cell: Element) {
  cell.querySelectorAll("br").forEach((lineBreak) => lineBreak.replaceWith(" "));
  cell
    .querySelectorAll(blockTags)
    .forEach((element) => element.replaceWith(" ", ...element.childNodes, " "));
}

function tablesToLines(page: Document) {
  for (const table of page.querySelectorAll("table")) {
    if (!table.isConnected) continue;
    const rows = [...table.rows];
    const isLayout = rows.every((row) => row.cells.length <= 1);
    const lines = rows.map((row) => {
      const line = page.createElement(isLayout ? "div" : "p");
      [...row.cells].forEach((cell, index) => {
        if (!isLayout) flattenCell(cell);
        if (index > 0) line.append(cellSeparator);
        line.append(...cell.childNodes);
      });
      return line;
    });
    const hasText = (line: HTMLElement) => /[^\s|]/.test(line.textContent);
    table.replaceWith(...lines.filter((line) => isLayout || hasText(line)));
  }
}

export function pastedHtml(html: string): string {
  const needsWork = /mso-list|<t[rdh]\b|<hr\b/i.test(html);
  if (!needsWork) return html;
  const source = startsInsideTable.test(html) ? `<table>${html}</table>` : html;
  const page = new DOMParser().parseFromString(source, "text/html");
  rebuildWordLists(page, page);
  tablesToLines(page);
  const last = page.body.lastElementChild;
  if (last?.matches("hr")) last.after(page.createElement("p"));
  return page.body.innerHTML;
}
