import { Fragment, type Node } from "@tiptap/pm/model";

const CELL_SEPARATOR = " | ";

function lineOf(cell: Node): { line: Node[]; pictures: Node[] } {
  const { schema } = cell.type;
  const line: Node[] = [];
  const pictures: Node[] = [];
  cell.descendants((node) => {
    if (node.type.name === "image") pictures.push(node);
    if (!node.isTextblock) return !node.isLeaf;
    if (line.length > 0 && node.content.size > 0) line.push(schema.text(" "));
    node.forEach((inline) => {
      line.push(inline.isText ? inline : schema.text(" "));
    });
    return false;
  });
  return { line, pictures };
}

export function flatTable(table: Node): Node[] {
  const { schema } = table.type;
  const out: Node[] = [];
  table.forEach((row) => {
    if (row.childCount === 1 && row.firstChild) {
      row.firstChild.forEach((block) => out.push(block));
      return;
    }
    const line: Node[] = [];
    const pictures: Node[] = [];
    row.forEach((cell, _offset, index) => {
      const own = lineOf(cell);
      if (index > 0) line.push(schema.text(CELL_SEPARATOR));
      line.push(...own.line);
      pictures.push(...own.pictures);
    });
    const paragraph = schema.node("paragraph", null, Fragment.fromArray(line));
    if (/[^\s|]/.test(paragraph.textContent)) out.push(paragraph);
    out.push(...pictures);
  });
  return out;
}

export function withoutTables(content: Fragment): Fragment {
  const out: Node[] = [];
  content.forEach((node) => {
    if (node.type.name === "table") out.push(...flatTable(node));
    else out.push(node);
  });
  return Fragment.fromArray(out);
}
