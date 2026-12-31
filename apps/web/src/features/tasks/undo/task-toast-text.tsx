import type { TaskDetail } from "@/api/generated/model/taskDetail";

export type NamedTask = Pick<TaskDetail, "id" | "key" | "title">;

export function TaskToastText({ task, reason }: { task: NamedTask; reason?: string }) {
  return (
    <>
      <span className="line-clamp-2 wrap-anywhere">
        {task.key} · {task.title}
      </span>
      {reason ? <span className="block">{reason}</span> : null}
    </>
  );
}
