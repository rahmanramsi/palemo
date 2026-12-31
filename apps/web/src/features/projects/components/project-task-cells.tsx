import { Link } from "@tanstack/react-router";
import { ChevronDownIcon } from "lucide-react";
import { Suspense, useRef, useState } from "react";

import type { Task } from "@/api/generated/model/task";
import { Button } from "@/components/ui/button";
import { PicCell } from "@/shared/display/pic-avatars";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { cn } from "@/shared/lib/utils";

const AssigneeEditor = lazyWithRetry(
  () => import("@/features/projects/components/project-task-assignee-editor"),
);
const preloadAssigneeEditor = () => void AssigneeEditor.preload();

const closedStatuses: readonly string[] = ["done", "rejected"];

export const isTaskClosed = (task: Task) => closedStatuses.includes(task.status);

export const canAssignTask = (task: Task) =>
  task.permissions?.can_edit === true && !isTaskClosed(task);

export function ProjectTaskLink({ task, stretched = false }: { task: Task; stretched?: boolean }) {
  return (
    <Link
      to="/tasks/$taskId"
      params={{ taskId: task.id }}
      dir="auto"
      className={cn(
        "line-clamp-2 font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline",
        stretched && "outline-none after:absolute after:inset-0 after:rounded-xl",
      )}
      title={task.title}
    >
      {task.title}
    </Link>
  );
}

export function ProjectTaskPic({ task, assignable }: { task: Task; assignable: boolean }) {
  const [editing, setEditing] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  if (!assignable || !canAssignTask(task)) return <PicCell people={task.assignees} />;
  return (
    <>
      <Button
        ref={buttonRef}
        type="button"
        variant="ghost"
        aria-haspopup="dialog"
        aria-expanded={editing}
        className="group/pic relative z-10 -ms-[0.5625rem] h-8 max-w-[calc(100%+0.5625rem)] min-w-0 justify-start gap-1 px-2 text-start font-normal pointer-coarse:h-11 pointer-coarse:px-2"
        onPointerEnter={preloadAssigneeEditor}
        onFocus={preloadAssigneeEditor}
        onClick={() => setEditing(true)}
      >
        <PicCell people={task.assignees} className="min-w-0" />
        <span className="sr-only">, {task.title}</span>
        <ChevronDownIcon
          aria-hidden="true"
          className="size-3.5 text-muted-foreground pointer-fine:opacity-0 pointer-fine:group-hover/pic:opacity-100 pointer-fine:group-focus-visible/pic:opacity-100 pointer-fine:group-aria-expanded/pic:opacity-100"
        />
      </Button>
      {editing ? (
        <Suspense fallback={null}>
          <AssigneeEditor
            task={task}
            anchor={buttonRef}
            onDone={() => {
              setEditing(false);
              requestAnimationFrame(() => buttonRef.current?.focus());
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}
