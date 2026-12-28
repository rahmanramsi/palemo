import { describe, expect, test } from "bun:test";

import { DetailInfoPanel } from "../../src/shared/detail/detail-info";
import { DetailOverflowMenu } from "../../src/shared/detail/detail-actions";
import { taskStatusDisplay } from "../../src/shared/display/task-status";
import { renderHtml } from "./render";

describe("taskStatusDisplay", () => {
  test("exceptions are badges", () => {
    expect(taskStatusDisplay("rejected")).toBe("badge");
  });

  test("the default state is not shown", () => {
    expect(taskStatusDisplay("todo")).toBe("none");
  });

  test("other states are plain text", () => {
    expect(taskStatusDisplay("in_progress")).toBe("text");
    expect(taskStatusDisplay("review")).toBe("text");
    expect(taskStatusDisplay("done")).toBe("text");
  });
});

describe("DetailInfoPanel", () => {
  const rows = [
    { label: "Division", value: "Operations" },
    { label: "Created by", value: "Rina" },
  ];

  test("is a collapsed disclosure labelled Info", () => {
    const html = renderHtml(<DetailInfoPanel rows={rows} />);
    expect(html).toContain('aria-expanded="false"');
    expect(html).toMatch(/<div id="[^"]+" hidden=""/);
    expect(html).toContain(">Info<");
    expect(html).toContain("<dt");
    expect(html).toContain("Operations");
  });

  test("can start open", () => {
    const html = renderHtml(<DetailInfoPanel rows={rows} defaultOpen />);
    expect(html).toContain('aria-expanded="true"');
    expect(html).not.toContain('hidden=""');
  });

  test("renders nothing without rows", () => {
    expect(renderHtml(<DetailInfoPanel rows={[]} />)).toBe("");
  });
});

test("the overflow menu renders nothing without actions", () => {
  expect(renderHtml(<DetailOverflowMenu actions={[]} />)).toBe("");
});
