import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { TaskPage } from "@/features/tasks/components/task-page";
import { optionalEnum } from "@/shared/lib/search";

const title = msg`Task`;

// `edit=details|planning`: the "Edit details" / "Edit assignee and dates" dialogs (URL-driven
// overlays, UX §8.2).
const searchSchema = z.object({
  edit: optionalEnum(["details", "planning"]),
});

// Task detail (J-S2, J-S4): checklist, details, dates, assignee and review history. The page
// component is code-split by autoCodeSplitting; 404/403/malformed ids show "Task not available".
export const Route = createFileRoute("/_app/tasks/$taskId")({
  validateSearch: searchSchema,
  staticData: { title },
  component: TaskPage,
});
