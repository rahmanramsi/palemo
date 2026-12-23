import { useLingui as useLinguiRuntime } from "@lingui/react";
import { linkOptions, useRouter } from "@tanstack/react-router";
import { cn } from "cn";
import type { MouseEvent } from "react";

import type { Task } from "@/api/generated/model/task";
import { panelRowClass } from "@/app/shell/row-class";
import { TaskNumber } from "@/shared/display/task-number";
import { taskStatusIcons, taskStatusLabels } from "@/shared/display/task-status";

const isPlainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

export function PinnedTaskLink({
  task,
  current,
}: {
  task: Pick<Task, "id" | "key" | "title" | "status">;
  current: boolean;
}) {
  const { i18n } = useLinguiRuntime();
  const router = useRouter();
  const target = linkOptions({ to: "/tasks/$taskId", params: { taskId: task.key } });
  const href = router.buildLocation(target).href;
  const preload = () => {
    router.preloadRoute(target).catch(() => undefined);
  };
  const Icon = taskStatusIcons[task.status];
  return (
    <a
      href={href}
      draggable={false}
      {...(current ? ({ "data-status": "active", "aria-current": "page" } as const) : {})}
      onMouseEnter={preload}
      onFocus={preload}
      onClick={(event) => {
        if (!isPlainClick(event)) return;
        event.preventDefault();
        void router.navigate(target);
      }}
      className={cn(panelRowClass, "min-h-7")}
    >
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      <span className="sr-only">{i18n._(taskStatusLabels[task.status])}, </span>
      <TaskNumber value={task.key} className="shrink-0 text-current opacity-70" />
      <span className="min-w-0 flex-1 truncate">{task.title}</span>
    </a>
  );
}
