import { describe, expect, test } from "bun:test";

import { PicAvatars } from "../src/shared/display/pic-avatars";
import { renderHtml } from "./components/render";

const people = [
  { id: "u1", name: "Dev Supervisor" },
  { id: "u2", name: "W2 Smoke Sup" },
];

describe("PicAvatars screen reader text", () => {
  test("names PIC by default", () => {
    const html = renderHtml(<PicAvatars people={people} withName />);
    expect(html).toContain("PIC: ");
    expect(html).not.toContain("Reviewer: ");
  });

  test("names reviewers as reviewers", () => {
    const html = renderHtml(<PicAvatars people={people} withName kind="reviewer" />);
    expect(html).toContain("Reviewer: ");
    expect(html).not.toContain("PIC: ");
  });
});
