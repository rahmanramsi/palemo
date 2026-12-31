import { describe, expect, test } from "bun:test";

import SafeMarkdown from "../src/shared/lib/safe-markdown";
import { renderHtml } from "./components/render";

const html = (source: string) => renderHtml(<SafeMarkdown>{source}</SafeMarkdown>);

describe("callouts and toggles", () => {
  test("a callout is labelled", () => {
    const out = html("> [!WARNING]\n> Careful");
    expect(out).toContain('data-callout="warning"');
    expect(out).toContain("Warning");
    expect(out).not.toContain("[!WARNING]");
  });

  test("a toggle starts closed and keeps its content as Markdown", () => {
    const out = html("<details>\n<summary>More</summary>\n\n**bold**\n\n</details>");
    expect(out).toMatch(/<details(?![^>]*\sopen)[^>]*>/);
    expect(out).toContain("<strong>bold</strong>");
  });
});

const withoutOwnIcons = (out: string) =>
  out.replace(/<svg [^>]*class="lucide[^>]*>.*?<\/svg>/g, "");

describe("raw HTML stays inert", () => {
  const attacks = [
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
    '<details open ontoggle="alert(1)">\n<summary>x</summary>\n\ny\n\n</details>',
    "<details>\n<summary><img src=x onerror=alert(1)></summary>\n\ny\n\n</details>",
    "<details>\n<summary>x</summary>\n\n<iframe src=//evil></iframe>\n\n</details>",
    "> [!NOTE]\n> <svg onload=alert(1)>",
    '<div style="position:fixed">x</div>',
    '<a href="javascript:alert(1)">x</a>',
  ];
  for (const source of attacks) {
    test(source.slice(0, 50).replaceAll("\n", " "), () => {
      expect(withoutOwnIcons(html(source))).not.toMatch(
        /<(?:script|img|iframe|svg)\b|<[^>]*\s(?:on\w+|style)=|href="javascript/i,
      );
    });
  }

  test("links keep only safe protocols", () => {
    const out = html(
      "[a](javascript:alert(1)) [b](data:text/html,x) [c](vbscript:x) [d](https://ok.example)",
    );
    expect(out).not.toMatch(/href="(?:javascript|data|vbscript)/i);
    expect(out).toContain('href="https://ok.example');
  });
});
