import { describe, expect, test } from "bun:test";

import { commentMarkdown } from "../src/features/collaboration/components/comment-text";

const id = (last: string) => `0193b5e2-7c1a-7d2e-9f00-00000000000${last}`;
const ana = { id: id("a"), name: "Ana" };
const junior = { id: id("b"), name: "Budi Jr." };
const odd = { id: id("c"), name: "*Bo* [x](javascript:1)" };
const people = [ana, junior, odd];
const at = (person: { id: string }) => `@[user:${person.id}]`;
const show = (body: string) => commentMarkdown(body, people, "Unknown person");

describe("mentions in a shown comment", () => {
  test("a name is bold and cannot inject Markdown", () => {
    expect(show(`Hi ${at(ana)}, ok`)).toBe("Hi **@Ana**, ok");
    expect(show(`${at(odd)} hi`)).toBe("**@\\*Bo\\* \\[x\\]\\(javascript:1\\)** hi");
  });

  test("someone unknown keeps a readable name", () => {
    expect(show(`@[user:${id("f")}]`)).toBe("**@Unknown person**");
  });

  test("inside bold text the marks are not doubled", () => {
    expect(show(`**ask ${at(ana)} now**`)).toBe("**ask @Ana now**");
    expect(show(`**${at(ana)}**`)).toBe("**@Ana**");
    expect(show(`*ask ${at(ana)}*`)).toBe("*ask **@Ana***");
  });

  test("inside code the name is plain", () => {
    expect(show(`\`${at(odd)}\``)).toBe("`@*Bo* [x](javascript:1)`");
  });

  test("bold is left out where it would show its marks", () => {
    expect(show(`x${at(ana)}`)).toBe("x@Ana");
    expect(show(`${at(ana)}${at(junior)}`)).toBe("**@Ana**@Budi Jr\\.");
    expect(show(`${at(junior)}x ${at(junior)} x`)).toBe("@Budi Jr\\.x **@Budi Jr\\.** x");
  });

  test("text without mentions is unchanged", () => {
    expect(show("a **b** @Ana")).toBe("a **b** @Ana");
  });
});
