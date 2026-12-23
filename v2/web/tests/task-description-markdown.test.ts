import { describe, expect, test } from "bun:test";
import { getSchema } from "@tiptap/core";
import { Fragment, type Node } from "@tiptap/pm/model";

import {
  openDescription,
  type OpenedDescription,
} from "../src/features/tasks/description/from-markdown";
import { descriptionExtensions } from "../src/features/tasks/description/schema";
import {
  composeDescription,
  descriptionToMarkdown,
} from "../src/features/tasks/description/to-markdown";
import { notRepresentable, representable } from "./fixtures/description-corpus";

const schema = getSchema(
  descriptionExtensions({ taskCheckbox: "Task", openToggle: "Open", closeToggle: "Close" }),
);

function open(source: string): OpenedDescription {
  const opened = openDescription(schema, source);
  if (!opened) throw new Error(`not representable: ${source}`);
  opened.doc.check();
  return opened;
}

const paragraph = (text: string): Node =>
  schema.node("paragraph", null, text ? [schema.text(text)] : []);
const docOf = (...nodes: Node[]) => schema.node("doc", null, nodes);
const childrenOf = (doc: Node) => Array.from({ length: doc.childCount }, (_, i) => doc.child(i));

describe("descriptions the editor can represent", () => {
  for (const [name, source] of Object.entries(representable)) {
    test(`${name}: opening changes nothing`, () => {
      const opened = open(source);
      expect(composeDescription(opened, opened.doc)).toBe(source);
    });
    test(`${name}: rewriting keeps the meaning`, () => {
      const { doc } = open(source);
      const text = descriptionToMarkdown(doc);
      expect(open(text).doc.toJSON()).toEqual(doc.toJSON());
      expect(descriptionToMarkdown(open(text).doc)).toBe(text);
    });
    test(`${name}: adding a block keeps every original byte`, () => {
      const opened = open(source);
      const after = opened.doc.copy(Fragment.from([...childrenOf(opened.doc), paragraph("added")]));
      const text = composeDescription(opened, after);
      const body = source.trimEnd();
      expect(text.endsWith("\n\nadded")).toBe(true);
      if (opened.blocks.length > 0) expect(text.startsWith(body)).toBe(true);
      const before = opened.doc.copy(
        Fragment.from([paragraph("added"), ...childrenOf(opened.doc)]),
      );
      const first = opened.blocks[0]?.start ?? 0;
      expect(composeDescription(opened, before)).toBe(`added\n\n${source.slice(first)}`);
    });
  }
});

describe("descriptions edited as plain Markdown", () => {
  for (const [name, source] of Object.entries(notRepresentable)) {
    test(name, () => expect(openDescription(schema, source)).toBeNull());
  }
});

describe("typed text", () => {
  const typed = (text: string) => descriptionToMarkdown(docOf(paragraph(text)));

  test("web addresses stay readable", () => {
    expect(typed("see https://example.com/a_b_c?x=1&y=2.")).toBe(
      "see <https://example.com/a_b_c?x=1&y=2>.",
    );
    expect(typed("https://example.com/a_b_c ok")).toBe("https://example.com/a_b_c ok");
    expect(typed("www.example.com and a_b@example.com ok")).toBe(
      "www.example.com and a_b@example.com ok",
    );
  });

  test("Markdown characters typed as text stay text", () => {
    for (const text of [
      "# not a heading",
      "- not a list",
      "1. not a list",
      "> not a quote",
      "[ ] not a task",
      "[!NOTE]",
      "*a* _b_ `c` ~~d~~",
      "<details>",
      "<b>x</b> &amp; &copy;",
      "| a | b |",
      "```",
      "---",
      "a\\b",
      "[x](javascript:alert(1))",
      "![x](y)",
      "[^1]",
      "    four spaces",
    ]) {
      const doc = open(typed(text)).doc;
      expect(doc.childCount).toBe(1);
      expect(doc.child(0).type.name).toBe("paragraph");
      expect(doc.textContent).toBe(text.trim());
      doc.descendants((node) => expect(node.marks).toHaveLength(0));
    }
  });

  test("empty paragraphs and control characters are left out", () => {
    const doc = docOf(paragraph("a\u0000b"), paragraph(""), paragraph("  "), paragraph("c"));
    expect(descriptionToMarkdown(doc)).toBe("ab\n\nc");
    expect(descriptionToMarkdown(docOf(paragraph("")))).toBe("");
  });

  test("an empty task item stays a task item", () => {
    const item = (text: string) => schema.node("taskItem", null, [paragraph(text)]);
    const doc = docOf(schema.node("taskList", null, [item("a"), item("")]));
    expect(open(descriptionToMarkdown(doc)).doc.toJSON()).toEqual(doc.toJSON());
  });

  test("space at the edge of bold text moves out of the bold", () => {
    const bold = schema.mark("bold");
    const doc = docOf(
      schema.node("paragraph", null, [
        schema.text("a"),
        schema.text(" b ", [bold]),
        schema.text("c"),
      ]),
    );
    expect(descriptionToMarkdown(doc)).toBe("a **b** c");
  });
});

describe("editing one block", () => {
  const source = "* a\n* b\n\nTitle\n=====\n\n1) x\n2) y\n\n\nlast __bold__";

  test("rewrites only that block", () => {
    const opened = open(source);
    const nodes = childrenOf(opened.doc);
    nodes[1] = schema.node("heading", { level: 1 }, [schema.text("New")]);
    expect(composeDescription(opened, docOf(...nodes))).toBe(
      "* a\n* b\n\n# New\n\n1) x\n2) y\n\n\nlast __bold__",
    );
  });

  test("moving a block keeps the bytes of every block", () => {
    const opened = open(source);
    const [list, title, ordered, last] = childrenOf(opened.doc) as [Node, Node, Node, Node];
    expect(composeDescription(opened, docOf(last, list, title, ordered))).toBe(
      "last __bold__\n\n* a\n* b\n\nTitle\n=====\n\n1) x\n2) y",
    );
  });

  test("lists that would merge stay separate", () => {
    const opened = open("- a\n\ntext\n\n- b");
    const doc = docOf(opened.doc.child(0), opened.doc.child(2));
    const text = composeDescription(opened, doc);
    expect(open(text).doc.toJSON()).toEqual(doc.toJSON());
  });
});

describe("random documents", () => {
  let seed = 7;
  const random = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * n);
  };
  const pick = <T>(items: readonly T[]): T => items[random(items.length)] as T;
  const words = ["a", "*", "_x_", "b c", "1.", "#", "&lt;", "|", "[z]", "`", "\\", "é", "~", "!"];

  const text = () => {
    const parts = Array.from({ length: 1 + random(4) }, () => {
      const names = ["bold", "italic", "strike"].filter(() => random(4) === 0);
      return schema.text(
        ` ${pick(words)}${random(2) ? " " : ""}`,
        names.map((n) => schema.mark(n)),
      );
    });
    return Fragment.from(parts);
  };
  const block = (depth: number): Node => {
    const kinds = ["paragraph", "heading", "codeBlock", "horizontalRule"];
    if (depth > 0)
      kinds.push("bulletList", "orderedList", "taskList", "blockquote", "callout", "details");
    const kind = pick(kinds);
    const children = () => Array.from({ length: 1 + random(3) }, () => block(depth - 1));
    switch (kind) {
      case "heading":
        return schema.node("heading", { level: 1 + random(6) }, text());
      case "codeBlock":
        return schema.node("codeBlock", { language: pick([null, "ts"]) }, [
          schema.text(pick(["x", "```\ny", "  z\n\n", "~~~"])),
        ]);
      case "horizontalRule":
        return schema.node("horizontalRule");
      case "bulletList":
      case "orderedList":
      case "taskList": {
        const item = kind === "taskList" ? "taskItem" : "listItem";
        const items = Array.from({ length: 1 + random(3) }, () =>
          schema.node(item, null, [
            schema.node("paragraph", null, text()),
            ...(random(3) === 0 ? children() : []),
          ]),
        );
        return schema.node(kind, { loose: random(2) === 0 }, items);
      }
      case "blockquote":
      case "callout":
        return schema.node(kind, null, children());
      case "details":
        return schema.node("details", null, [
          schema.node("detailsSummary", null, [schema.text(pick(["s", "<b>", "&amp;", "a > b"]))]),
          schema.node("detailsContent", null, children()),
        ]);
      default:
        return schema.node("paragraph", null, text());
    }
  };
  const words_ = (doc: Node) =>
    doc.textBetween(0, doc.content.size, " ").replaceAll(/\s+/g, " ").trim();

  test("never lose text and settle after one write", () => {
    for (let i = 0; i < 1500; i++) {
      const doc = docOf(...Array.from({ length: 1 + random(4) }, () => block(3)));
      const written = descriptionToMarkdown(doc);
      const read = openDescription(schema, written);
      if (!read) throw new Error(`not readable:\n${written}`);
      if (words_(read.doc) !== words_(doc)) throw new Error(written);
      expect(composeDescription(read, read.doc)).toBe(written);
    }
  });
});
