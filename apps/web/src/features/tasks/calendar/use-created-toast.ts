import { useLingui } from "@lingui/react/macro";
import { useRouter } from "@tanstack/react-router";

import type { Task } from "@/api/generated/model/task";
import { toast } from "@/components/ui/toast-manager";
import { openedFromBoard } from "@/features/tasks/opened-from";

const CREATED_TOAST_MS = 8000;

export function useCreatedToast(project?: string) {
  const { t } = useLingui();
  const router = useRouter();
  return ({ id, title }: Pick<Task, "id" | "title">) =>
    toast.add({
      type: "success",
      title: t`Task “${title}” created`,
      timeout: CREATED_TOAST_MS,
      actionProps: {
        children: t`Open task`,
        onClick: () =>
          void router.navigate({
            to: "/tasks/$taskId",
            params: { taskId: id },
            state: openedFromBoard(project),
          }),
      },
    });
}
