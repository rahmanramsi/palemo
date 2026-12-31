import { describe, expect, test } from "bun:test";
import type { Node } from "@tiptap/pm/model";

import { blockSetFor, readingSchema } from "../src/shared/editor/block-set";
import { caretAtOffset, typedTail } from "../src/shared/editor/caret";
import { createEchoGuard } from "../src/shared/editor/echo-guard";
import { filesIn } from "../src/shared/editor/files";
import { openMarkdown, type OpenedMarkdown } from "../src/shared/editor/from-markdown";
import { isBlankMarkdown, markdownLength } from "../src/shared/editor/markdown-content";
import {
  labelsToTokens,
  mentionQueryBefore,
  tokensToLabels,
} from "../src/shared/editor/mention-tokens";
import { isBlankDoc } from "../src/shared/editor/doc-content";
import { composeMarkdown } from "../src/shared/editor/compose-markdown";
import { docToMarkdown } from "../src/shared/editor/to-markdown";
import { notRepresentable, representable } from "./fixtures/description-corpus";

const ana = { id: "0193b5e2-7c1a-7d2e-9f00-00000000000a", name: "Ana" };
const anaRita = { id: "0193b5e2-7c1a-7d2e-9f00-00000000000b", name: "Ana Rita" };
const token = `@[user:${ana.id}]`;
const comment = readingSchema("compact", true);
const note = readingSchema("compact", false);

function open(schema: typeof comment, source: string): OpenedMarkdown {
  const opened = openMarkdown(schema, source);
  if (!opened) throw new Error(`not representable: ${source}`);
  opened.doc.check();
  return opened;
}

function mentionsIn(doc: Node): string[] {
  const ids: string[] = [];
  doc.descendants((node) => {
    if (node.type.name === "mention") ids.push(String(node.attrs["id"]));
  });
  return ids;
}

describe("compact text", () => {
  const sources = {
    "old plain text": "Sudah dicek.\nTolong rapikan lampiran 2 & 3 (halaman 4-5).\n\nTerima kasih!",
    marks: "**a** *b* ~~c~~ `d` [e](https://example.com)",
    lists: "- a\n- b\n  1. c\n  2. d",
    "windows newlines": "satu\r\ndua\r\n\r\ntiga",
  };
  for (const [name, source] of Object.entries(sources)) {
    test(`${name} opens unchanged and rewrites with the same meaning`, () => {
      const opened = open(note, source);
      expect(blockSetFor(source, "compact", false)).toBe("compact");
      expect(composeMarkdown(opened, opened.doc)).toBe(source);
      const written = docToMarkdown(opened.doc);
      expect(open(note, written).doc.toJSON()).toEqual(opened.doc.toJSON());
    });
  }

  test("older text with other blocks keeps them", () => {
    for (const source of ["# a", "> a", "```\na\n```", "- [ ] a", "> [!NOTE]\n> a"]) {
      expect(openMarkdown(note, source)).toBeNull();
      expect(blockSetFor(source, "compact", true)).toBe("full");
    }
  });

  test("everything the full editor reads is still editable, the rest stays Markdown", () => {
    for (const source of Object.values(representable)) {
      expect(blockSetFor(source, "compact", true)).not.toBeNull();
      expect(blockSetFor(source, "full", false)).toBe("full");
    }
    for (const source of Object.values(notRepresentable)) {
      expect(blockSetFor(source, "compact", true)).toBeNull();
      expect(blockSetFor(source, "full", false)).toBeNull();
    }
  });

  test("hostile links and HTML never become nodes", () => {
    for (const source of [
      "[x](javascript:alert(1))",
      "[x](JaVaScRiPt:alert(1))",
      "[x](data:text/html,<script>1</script>)",
      "[x](vbscript:x)",
      "a <img src=x onerror=alert(1)> b",
      "<script>alert(1)</script>",
      "<iframe src='//example.com'></iframe>",
    ]) {
      expect(blockSetFor(source, "compact", true)).toBeNull();
      expect(blockSetFor(source, "full", true)).toBeNull();
      const typed = comment.node("doc", null, [
        comment.node("paragraph", null, [comment.text(source)]),
      ]);
      const read = open(comment, docToMarkdown(typed)).doc;
      expect(read.textContent).toBe(source);
      read.descendants((node) => expect(node.marks).toHaveLength(0));
    }
  });
});

describe("mentions", () => {
  test("round-trip in the stored form", () => {
    for (const source of [
      token,
      `Hi ${token}, please check`,
      `**Hi ${token}** and *${token}*`,
      `a**${token}**b`,
      `- ${token}\n- b ${token}`,
      `${token}\n${token}`,
      `${token}  \nnext`,
      `[see ${token}](https://example.com)`,
      `mail a@example.com ${token}.`,
    ]) {
      const opened = open(comment, source);
      const count = source.split(token).length - 1;
      expect(mentionsIn(opened.doc)).toEqual(Array.from({ length: count }, () => ana.id));
      expect(composeMarkdown(opened, opened.doc)).toBe(source);
      const written = docToMarkdown(opened.doc);
      expect(written.split(token).length - 1).toBe(count);
      expect(open(comment, written).doc.toJSON()).toEqual(opened.doc.toJSON());
    }
  });

  test("text beside a mention cannot change it", () => {
    for (const [before, after] of [
      ["", "(/x)"],
      ["", "[x]"],
      ["", ": x"],
      ["!", ""],
      ["\\", "\\"],
      ["name", "name"],
      ["[", "](/x)"],
      ["`", "`"],
      ["<", ">"],
      ["*", "*"],
    ] as const) {
      const doc = comment.node("doc", null, [
        comment.node("paragraph", null, [
          ...(before ? [comment.text(before)] : []),
          comment.node("mention", { id: ana.id }),
          ...(after ? [comment.text(after)] : []),
        ]),
      ]);
      const written = docToMarkdown(doc);
      expect(written).toContain(token);
      expect(open(comment, written).doc.toJSON()).toEqual(doc.toJSON());
    }
  });

  test("a token typed as text does not mention anyone", () => {
    const doc = comment.node("doc", null, [comment.node("paragraph", null, [comment.text(token)])]);
    const written = docToMarkdown(doc);
    expect(written).not.toContain(token);
    expect(mentionsIn(open(comment, written).doc)).toEqual([]);
  });

  test("tokens in code stay code", () => {
    for (const source of [`\`${token}\` x`, `\`\`\`\n${token}\n\`\`\``]) {
      const schema = readingSchema("full", true);
      const opened = open(schema, source);
      expect(mentionsIn(opened.doc)).toEqual([]);
      expect(docToMarkdown(opened.doc)).toBe(source);
    }
  });

  test("editors without mentions leave the token as text", () => {
    const opened = open(note, token);
    expect(opened.doc.textContent).toBe(token);
    expect(composeMarkdown(opened, opened.doc)).toBe(token);
  });

  test("plain text shows names and keeps ids", () => {
    const people = [ana, anaRita];
    const source = `@[user:${anaRita.id}] and ${token}, @Anabel`;
    expect(tokensToLabels(source, people)).toBe("@Ana Rita and @Ana, @Anabel");
    expect(labelsToTokens(tokensToLabels(source, people), people)).toBe(source);
  });

  test("two people with one name keep their own ids", () => {
    const people = [ana, { ...anaRita, name: "Ana" }];
    const source = `@[user:${anaRita.id}] ${token}`;
    expect(labelsToTokens(tokensToLabels(source, people), people)).toBe(source);
  });

  test("the query starts at an @ that begins a word", () => {
    expect(mentionQueryBefore("hello @an")).toEqual({ start: 6, query: "an" });
    expect(mentionQueryBefore("@ana ri")).toEqual({ start: 0, query: "ana ri" });
    for (const text of ["mail a@b", "@ ana", "@ana  x", "none", `@${"a".repeat(41)}`]) {
      expect(mentionQueryBefore(text)).toBeNull();
    }
  });
});

describe("blank text", () => {
  const blank = [
    "",
    "  \n\t",
    "\u200b",
    "&nbsp;",
    "****",
    "- ",
    "-\n-\n",
    "1. ",
    "> ",
    "#",
    "---",
    "```\n```",
    "<br>",
    "<!-- x -->",
    "[](https://example.com)",
    "> [!NOTE]",
    "[1]: https://example.com",
  ];
  const written = [
    "a",
    "👍",
    "?",
    "**a**",
    "- a",
    "\\*\\*",
    "5",
    "2026",
    "`x`",
    "[a](https://example.com)",
    "https://example.com",
    token,
    "```\nx\n```",
    "| a |\n|---|",
    "a < b",
    "日本語",
  ];
  test("marks without content are blank", () => {
    expect(isBlankMarkdown("- [ ] ")).toBe(true);
    for (const source of blank) expect([source, isBlankMarkdown(source)]).toEqual([source, true]);
    for (const source of written) {
      expect([source, isBlankMarkdown(source)]).toEqual([source, false]);
    }
  });

  test("agrees with what the editor shows", () => {
    const schema = readingSchema("full", true);
    for (const source of [...blank, ...written, ...Object.values(representable)]) {
      const opened = openMarkdown(schema, source);
      if (opened)
        expect([source, isBlankMarkdown(source)]).toEqual([source, isBlankDoc(opened.doc)]);
    }
  });

  test("stays fast on hostile input", () => {
    const started = performance.now();
    for (const part of ["<", "[", "- ", "-", "`", "&", "[]", "<!--", "> ", "\\", "|", "* ", "]("]) {
      isBlankMarkdown(part.repeat(Math.floor(10_000 / part.length)));
      isBlankMarkdown(`${part.repeat(Math.floor(10_000 / part.length))}x`);
    }
    expect(performance.now() - started).toBeLessThan(500);
  });

  test("length counts characters like the server", () => {
    expect(markdownLength(" 👍a ")).toBe(2);
  });
});

describe("typing while the editor loads", () => {
  const at = (source: string, offset: number) => {
    const { doc } = open(comment, source);
    const caret = caretAtOffset(comment, doc, source, offset);
    return doc.textBetween(0, caret, "|", "@");
  };
  test("the caret keeps its place", () => {
    expect(at("one two", 3)).toBe("one");
    expect(at("one\n\ntwo", 7)).toBe("one|tw");
    expect(at("**bold** x", 10)).toBe("bold x");
    expect(at(`${token} hi`, token.length + 2)).toBe("@ h");
  });

  test("trailing spaces and new lines are kept", () => {
    expect(typedTail("hello ")).toEqual({ newLine: false, text: " " });
    expect(typedTail("hello\n")).toEqual({ newLine: true, text: "" });
    expect(typedTail("")).toEqual({ newLine: false, text: "" });
  });
});

describe("values from the form", () => {
  test("late echoes never undo newer typing", () => {
    const guard = createEchoGuard("");
    guard.sent("a");
    guard.sent("ab");
    expect(guard.replaces("a")).toBe(false);
    expect(guard.replaces("ab")).toBe(false);
    expect(guard.current()).toBe("ab");
  });

  test("clearing after sending replaces the text", () => {
    const guard = createEchoGuard("");
    guard.sent("a");
    expect(guard.replaces("a")).toBe(false);
    expect(guard.replaces("")).toBe(true);
    expect(guard.current()).toBe("");
  });
});

test("pasted Word text stays text while an image alone is a file", () => {
  const file = new File(["x"], "x.png", { type: "image/png" });
  const data = (types: string[]) =>
    ({ types, files: [file], getData: () => "Isi" }) as unknown as DataTransfer;
  expect(filesIn(data(["text/plain", "text/html", "Files"]))).toEqual([]);
  expect(filesIn(data(["text/html", "Files"]))).toEqual([file]);
  expect(filesIn(data(["Files"]))).toEqual([file]);
  expect(filesIn(null)).toEqual([]);
});
