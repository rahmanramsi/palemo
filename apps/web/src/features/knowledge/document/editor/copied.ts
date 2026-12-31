import type { Editor } from "@tiptap/core";
import {
  DOMSerializer,
  type DOMOutputSpec,
  type Mark,
  type Node,
  type Schema,
} from "@tiptap/pm/model";

import { numberings } from "@/features/knowledge/document/editor/canonical";

function lineAttributes(node: Node) {
  const align = node.attrs["textAlign"] as string | null;
  return align ? { "data-align": align, style: `text-align:${align}` } : {};
}

function cell(tag: "td" | "th") {
  return ({ attrs }: Node): DOMOutputSpec => {
    const background = attrs["background"] as string | null;
    const widths = attrs["colwidth"] as number[] | null;
    return [
      tag,
      {
        colspan: attrs["colspan"] > 1 ? String(attrs["colspan"]) : null,
        rowspan: attrs["rowspan"] > 1 ? String(attrs["rowspan"]) : null,
        "data-colwidth": widths?.join(",") ?? null,
        "data-background": background,
        style: `border:1px solid #999999${background ? `;background-color:${background}` : ""}`,
      },
      0,
    ];
  };
}

const listStyles: Readonly<Record<string, string>> = Object.fromEntries(
  numberings.map((one) => [one, `list-style-type:${one}`]),
);

function serializer(schema: Schema): DOMSerializer {
  const { image, orderedList } = DOMSerializer.nodesFromSchema(schema);
  const color =
    (tag: string, property: string) =>
    (mark: Mark): DOMOutputSpec => {
      const value = mark.attrs["color"] as string;
      return [tag, { "data-color": value, style: `${property}:${value}` }, 0];
    };
  return new DOMSerializer(
    {
      ...DOMSerializer.nodesFromSchema(schema),
      paragraph: (node) => ["p", lineAttributes(node), 0],
      heading: (node) => {
        const level = String(node.attrs["level"]);
        return [`h${level}`, { ...lineAttributes(node), "data-level": level }, 0];
      },
      table: () => ["table", { style: "border-collapse:collapse" }, ["tbody", 0]],
      tableCell: cell("td"),
      tableHeader: cell("th"),
      orderedList: (node) => {
        const [tag, attributes, hole] = orderedList?.(node) as [string, object, 0];
        const style = listStyles[String(node.attrs["numbering"])];
        return style ? [tag, { ...attributes, style }, hole] : [tag, attributes, hole];
      },
      image: (node) => {
        const [tag, attributes] = image?.(node) as [string, { src: string | null }];
        const src = attributes.src && new URL(attributes.src, globalThis.location.href).href;
        return [tag, { ...attributes, src }];
      },
    },
    {
      ...DOMSerializer.marksFromSchema(schema),
      textColor: color("span", "color"),
      highlight: color("mark", "background-color"),
    },
  );
}

const serializers = new WeakMap<Schema, DOMSerializer>();

export function clipboardSerializer({ schema }: Pick<Editor, "schema">): DOMSerializer {
  const known = serializers.get(schema);
  if (known) return known;
  const made = serializer(schema);
  serializers.set(schema, made);
  return made;
}
