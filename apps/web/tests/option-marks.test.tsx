import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { DivisionTile } from "@/shared/display/division-tile";
import { PersonInitials } from "@/shared/display/person-initials";
import { TaskPriorityIcon } from "@/shared/display/task-priority-icon";
import { taskPriorityOptions } from "@/shared/display/task-priority";
import { taskStatusIcons } from "@/shared/display/task-status-icons";

describe("option marks", () => {
  test("stay out of the accessible name", () => {
    const marks = [
      <PersonInitials key="person" name="Rina Kartikasari" />,
      <PersonInitials key="nobody" name={null} />,
      <DivisionTile key="division" prefix="OPERA" />,
      ...taskPriorityOptions.map((p) => <TaskPriorityIcon key={p} priority={p} />),
    ];
    for (const mark of marks) expect(renderToStaticMarkup(mark)).toContain('aria-hidden="true"');
  });

  test("show initials and three prefix letters", () => {
    expect(renderToStaticMarkup(<PersonInitials name="Rina Kartikasari" />)).toContain(">RK<");
    expect(renderToStaticMarkup(<DivisionTile prefix="OPERA" />)).toContain(">OPE<");
  });

  test("differ by shape for every priority and status", () => {
    const shape = (html: string) => html.replaceAll(/class="[^"]*"/gu, "");
    const priorities = taskPriorityOptions.map((p) =>
      shape(renderToStaticMarkup(<TaskPriorityIcon priority={p} />)),
    );
    expect(new Set(priorities).size).toBe(priorities.length);
    const statuses = Object.values(taskStatusIcons).map((Icon) =>
      shape(renderToStaticMarkup(<Icon />)),
    );
    expect(new Set(statuses).size).toBe(statuses.length);
  });
});
