import type { NodeViewRenderer } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";

import { fittedColumns } from "@/features/knowledge/document/editor/column-widths";

const COLLAPSED_BORDER_PX = 1;

function columnWidths(table: Node): number[] {
  const widths: number[] = [];
  table.firstChild?.forEach((cell) => {
    const own = cell.attrs["colwidth"] as number[] | null;
    for (let i = 0; i < (cell.attrs["colspan"] as number); i++) widths.push(own?.[i] ?? 0);
  });
  return widths;
}

export const tableView: NodeViewRenderer = ({ node: first }) => {
  const dom = document.createElement("div");
  dom.className = "doc-table";
  const table = dom.appendChild(document.createElement("table"));
  const columns = table.appendChild(document.createElement("colgroup"));
  const contentDOM = table.appendChild(document.createElement("tbody"));
  let widths: number[] = [];
  let shown = "";
  let room = 0;
  const show = () => {
    const areAllSet = widths.length > 0 && widths.every((width) => width > 0);
    const natural = areAllSet ? widths.reduce((sum, width) => sum + width, 0) : Infinity;
    const fitted = room > 0 ? fittedColumns(widths, Math.min(room, natural)) : widths;
    const next = fitted.join();
    if (next === shown) return;
    shown = next;
    columns.replaceChildren(
      ...fitted.map((width) => {
        const column = document.createElement("col");
        if (width > 0) column.style.width = `${width}px`;
        return column;
      }),
    );
    const isFixed = room > 0 || areAllSet;
    table.style.width = isFixed ? `${fitted.reduce((sum, width) => sum + width, 0)}px` : "";
  };
  const read = (node: Node) => {
    widths = columnWidths(node);
    show();
  };
  const measure = () => {
    if (!dom.isConnected) return;
    const width = Math.max(0, dom.clientWidth - COLLAPSED_BORDER_PX);
    if (width === room) return;
    room = width;
    show();
  };
  let frame = 0;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(measure);
  });
  observer.observe(dom);
  queueMicrotask(measure);
  read(first);
  return {
    dom,
    contentDOM,
    update: (node) => {
      if (node.type !== first.type) return false;
      read(node);
      return true;
    },
    destroy: () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    },
    ignoreMutation: (mutation) =>
      mutation.type !== "selection" && !contentDOM.contains(mutation.target),
  };
};
