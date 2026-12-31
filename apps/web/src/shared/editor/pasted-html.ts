const wordList = /mso-list:\s*(?!ignore|none)[^;"']*?level(\d+)/i;
const wordMarker = "[style*='mso-list'][style*='gnore']";
const orderedMarker = /^\s*\(?([0-9]+|[a-z]+)[.)]/i;
const blockTags =
  "address, article, blockquote, dd, div, dl, dt, h1, h2, h3, h4, h5, h6, li, ol, p, pre, section, table, tbody, td, tfoot, th, thead, tr, ul";
const cellSeparator = " | ";
const startsInsideTable = /^(?:\s*<meta[^>]*>)*\s*<(?:tr|td|th|tbody|thead|colgroup)\b/i;

type OpenList = { level: number; list: HTMLElement; item: HTMLElement };

function markerOf(paragraph: Element): string {
  const markers = [...paragraph.querySelectorAll(wordMarker)];
  const text = markers.map((marker) => marker.textContent).join("");
  markers.forEach((marker) => marker.remove());
  return text;
}

function newList(marker: string, page: Document): HTMLElement {
  const ordered = orderedMarker.exec(marker)?.[1];
  const list = page.createElement(ordered === undefined ? "ul" : "ol");
  const start = Number(ordered);
  if (Number.isInteger(start) && start !== 1) list.setAttribute("start", String(start));
  return list;
}

function rebuildWordLists(page: Document) {
  let open: OpenList[] = [];
  let previous: Element | null = null;
  for (const paragraph of page.querySelectorAll("p[style*='mso-list']")) {
    const level = Number(wordList.exec(paragraph.getAttribute("style") ?? "")?.[1]);
    if (!level) continue;
    const root = open[0]?.list;
    if (!root || root !== previous || paragraph.previousElementSibling !== root) open = [];
    const marker = markerOf(paragraph);
    while (open.length > 1 && (open.at(-1)?.level ?? 0) > level) open.pop();
    const item = page.createElement("li");
    item.append(...paragraph.childNodes);
    const parent = open.at(-1);
    if (parent && parent.level >= level) {
      parent.list.append(item);
      parent.item = item;
      paragraph.remove();
    } else {
      const list = newList(marker, page);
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
  rebuildWordLists(page);
  tablesToLines(page);
  const last = page.body.lastElementChild;
  if (last?.matches("hr")) last.after(page.createElement("p"));
  return page.body.innerHTML;
}
