import { createLucideIcon, type IconNode, type LucideIcon } from "lucide-react";

import type { TaskPriority } from "@/api/generated/model/taskPriority";

const bars = [
  { x: "3", y: "14", height: "7" },
  { x: "9.75", y: "8.5", height: "12.5" },
  { x: "16.5", y: "3", height: "18" },
];

const levelNode = (level: number): IconNode =>
  bars.map((bar, index) => [
    "rect",
    {
      ...bar,
      width: "4.5",
      rx: "1.25",
      fill: "currentColor",
      stroke: "none",
      opacity: index < level ? "1" : "0.3",
      key: bar.x,
    },
  ]);

export const taskPriorityIcons: Readonly<Record<TaskPriority, LucideIcon>> = {
  low: createLucideIcon("task-priority-low", levelNode(1)),
  normal: createLucideIcon("task-priority-normal", levelNode(2)),
  high: createLucideIcon("task-priority-high", levelNode(3)),
  urgent: createLucideIcon("task-priority-urgent", [
    [
      "rect",
      {
        x: "2",
        y: "2",
        width: "20",
        height: "20",
        rx: "5",
        fill: "currentColor",
        stroke: "none",
        key: "box",
      },
    ],
    [
      "path",
      {
        d: "M12 7v5.5M12 16.75v.01",
        stroke: "var(--background)",
        strokeWidth: "2.75",
        key: "mark",
      },
    ],
  ]),
};
