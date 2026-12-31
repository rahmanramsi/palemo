import { describe, expect, test } from "bun:test";

import { DropdownMenu } from "../../src/components/ui/dropdown-menu";
import { boardColumnsWithRejected } from "../../src/features/tasks/board/board-model";
import { TaskStatusMenuOptions } from "../../src/features/tasks/components/task-status-control";
import { renderHtml } from "./render";

describe("task status control", () => {
  test("open Move to menu renders its label and every status", () => {
    const options = boardColumnsWithRejected.map((status) => ({
      status,
      plan:
        status === "in_progress"
          ? ({ kind: "none" } as const)
          : ({ kind: "move", status, submit: status === "review" } as const),
    }));
    const html = renderHtml(
      <DropdownMenu open>
        <TaskStatusMenuOptions current="in_progress" options={options} onChoose={() => undefined} />
      </DropdownMenu>,
    );
    expect(html).toContain("Move to");
    expect(html.match(/role="menuitemradio"/g)).toHaveLength(boardColumnsWithRejected.length);
    expect(html).toContain('data-task-status-option="rejected"');
  });
});
