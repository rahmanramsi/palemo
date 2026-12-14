// Inline assignee editor for one row of a project's task list (J-M2: tasks created from a template
// start unassigned). Lazy chunk loaded by project-tasks-section.tsx when "Assign" is pressed, so
// the people picker (Base UI Combobox + /people query) stays out of the detail page chunk.
// Choosing a person sends PATCH /tasks/{id} { assignee_id } with If-Match; the API decides (403,
// 412, 422 assignee not in the division) and the list is refreshed by the mutation.
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { XIcon } from "lucide-react";
import { useEffect, useId, useRef, type RefObject } from "react";

import { isVersionMismatchError } from "@/api/client";
import type { Task } from "@/api/generated/model/task";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { problemMessage } from "@/api/problem-messages";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle } from "@/components/ui/popover";
import { toast } from "@/components/ui/toast-manager";
import { invalidateTaskLists } from "@/features/projects/queries";
import { usePatchTask } from "@/features/tasks/mutations";
import { PeoplePicker } from "@/shared/pickers/people-picker";

export default function ProjectTaskAssigneeEditor({
  task,
  anchor,
  onDone,
}: {
  task: Task;
  /** Desktop: open in a popover anchored here (the row's button) instead of inline. */
  anchor?: RefObject<HTMLElement | null> | undefined;
  /** Leave edit mode (after a save, a failure or Cancel); the row returns focus to its button. */
  onDone: () => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const queryClient = useQueryClient();
  const { patch, isPending } = usePatchTask();
  const id = useId();
  const title = task.title;

  // Phones (no anchor): the people Drawer opens at once, so one tap on "Change" shows the list and
  // no keyboard (F-14); closing it without a pick leaves edit mode.
  const sheet = !anchor;
  const saving = useRef(false);

  // Desktop: the editor replaces the "Assign" button: move focus into the picker at once.
  useEffect(() => {
    if (!sheet) document.getElementById(id)?.focus();
  }, [id, sheet]);

  const choose = async (next: UserSummary | null) => {
    if (isPending || !next || next.id === task.assignee_id) return;
    saving.current = true;
    try {
      // No toast: the row shows the new assignee at once (W-27).
      await patch(task, { assignee_id: next.id });
    } catch (e) {
      // 412: someone changed the task; reload the list so the next try uses the new version.
      if (isVersionMismatchError(e)) void invalidateTaskLists(queryClient);
      toast.add({ type: "error", title: i18n._(problemMessage(e)) });
    }
    onDone();
  };

  const picker = (
    <PeoplePicker
      control={{ id }}
      value={task.assignee}
      onValueChange={(next) => void choose(next)}
      filters={{ division_id: task.division_id }}
      disabled={isPending}
      placeholder={t`Search by name`}
      openDrawerOnMount={sheet}
      onOpenChange={(open) => {
        if (sheet && !open && !saving.current) onDone();
      }}
      className="min-w-0 flex-1"
    />
  );

  if (anchor) {
    return (
      <Popover
        open
        onOpenChange={(open) => {
          if (!open) onDone();
        }}
      >
        <PopoverContent
          anchor={anchor}
          align="start"
          className="w-72 gap-2 p-3"
          aria-busy={isPending || undefined}
        >
          <PopoverTitle>
            <label htmlFor={id} className="block [overflow-wrap:anywhere]">
              {t`Assignee of ${title}`}
            </label>
          </PopoverTitle>
          {picker}
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <div
      className="relative z-10 flex w-full min-w-0 items-center gap-1"
      aria-busy={isPending || undefined}
      onKeyDown={(e) => {
        // The combobox closes its list on the first Escape; a second Escape leaves edit mode.
        if (e.key === "Escape" && !e.defaultPrevented) onDone();
      }}
    >
      <label htmlFor={id} className="sr-only">
        {t`Assignee of ${title}`}
      </label>
      {picker}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t`Cancel`}
        onClick={onDone}
        className="shrink-0"
      >
        <XIcon aria-hidden="true" />
      </Button>
    </div>
  );
}
