import {
  BanIcon,
  CircleIcon,
  CircleXIcon,
  createLucideIcon,
  type IconNode,
  type LucideIcon,
} from "lucide-react";

import type { TaskStatus } from "@/api/generated/model/taskStatus";

const ring: IconNode[number] = ["circle", { cx: "12", cy: "12", r: "10", key: "ring" }];
const solid = { fill: "currentColor", stroke: "none" };

const DottedCircleIcon = createLucideIcon("task-status-dotted", [
  ["circle", { cx: "12", cy: "12", r: "10", strokeDasharray: "0.01 4.478", key: "dots" }],
]);
const HalfCircleIcon = createLucideIcon("task-status-half", [
  ring,
  ["path", { d: "M12 6a6 6 0 0 1 0 12z", ...solid, key: "half" }],
]);
const MostCircleIcon = createLucideIcon("task-status-most", [
  ring,
  ["path", { d: "M12 12V6a6 6 0 1 1-6 6z", ...solid, key: "most" }],
]);
const FullCheckIcon = createLucideIcon("task-status-check", [
  ["circle", { cx: "12", cy: "12", r: "11", ...solid, key: "disc" }],
  [
    "path",
    { d: "m7.5 12.5 3 3 6-6.5", stroke: "var(--background)", strokeWidth: "2.5", key: "check" },
  ],
]);

export const taskStatusIcons: Readonly<Record<TaskStatus, LucideIcon>> = {
  backlog: DottedCircleIcon,
  todo: CircleIcon,
  in_progress: HalfCircleIcon,
  review: MostCircleIcon,
  blocked: BanIcon,
  done: FullCheckIcon,
  rejected: CircleXIcon,
};
