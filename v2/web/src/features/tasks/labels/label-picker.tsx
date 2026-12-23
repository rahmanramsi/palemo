import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { SettingsIcon, TagIcon } from "lucide-react";
import { Suspense, useId, useState } from "react";

import { problemMessage } from "@/api/problem-messages";
import type { Task } from "@/api/generated/model/task";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "@/components/ui/toast-manager";
import { usePickerStart } from "@/features/tasks/detail/picker-start";
import {
  MAX_LABELS_PER_TASK,
  labelToneClass,
  labelsFromIds,
  sameLabelIds,
  toggleLabelId,
} from "@/features/tasks/labels/label-model";
import { useDivisionLabels, useSetTaskLabelsAction } from "@/features/tasks/labels/queries";
import { updateCachedTask } from "@/features/tasks/queries";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { cn } from "@/shared/lib/utils";

const ManageLabelsDialog = lazyWithRetry(
  () => import("@/features/tasks/labels/manage-labels-dialog"),
);

const SEARCH_FROM = 9;

export type LabelPickerTask = Pick<
  Task | TaskDetail,
  "id" | "division_id" | "labels" | "permissions"
>;

export function LabelPicker({
  task,
  onChanged,
  className,
}: {
  task: LabelPickerTask;
  onChanged?: ((task: TaskDetail) => void) | undefined;
  className?: string | undefined;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const queryClient = useQueryClient();
  const start = usePickerStart();
  const [open, setOpen] = useState(start !== null);
  const [manageOpen, setManageOpen] = useState(false);
  const [manageMounted, setManageMounted] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const listId = useId();
  const canLabel = task.permissions?.can_label === true;
  const labels = useDivisionLabels(open || manageOpen ? task.division_id : undefined);
  const { save, isPending } = useSetTaskLabelsAction(task);
  if (!canLabel) return null;

  const current = task.labels.map((l) => l.id);
  const items = labels.data?.items ?? [];
  const canManage = labels.data?.can_manage === true;
  const needle = query.trim().toLocaleLowerCase();
  const shown = needle ? items.filter((l) => l.name.toLocaleLowerCase().includes(needle)) : items;
  const atMax = draft.length >= MAX_LABELS_PER_TASK;
  const count = draft.length;

  const commit = async (next: string[]) => {
    if (sameLabelIds(next, current)) return;
    const previous = task.labels;
    const optimistic = labelsFromIds(next, items);
    updateCachedTask(queryClient, task.id, (prev) => ({ ...prev, labels: optimistic }));
    try {
      const updated = await save(next);
      onChanged?.(updated);
    } catch (e) {
      updateCachedTask(queryClient, task.id, (prev) => ({ ...prev, labels: previous }));
      toast.add({ type: "error", title: i18n._(problemMessage(e)) });
    }
  };

  const onOpenChange = (next: boolean) => {
    if (next) {
      setDraft(current);
      setQuery("");
    } else {
      void commit(draft);
    }
    setOpen(next);
    if (!next) start?.onClosed();
  };

  const openManage = () => {
    onOpenChange(false);
    setManageMounted(true);
    setManageOpen(true);
  };

  const empty = labels.isError
    ? i18n._(problemMessage(labels.error))
    : labels.isPending
      ? t`Loading…`
      : items.length === 0
        ? t`No labels`
        : shown.length === 0
          ? t`No matches`
          : null;
  const triggerName = task.labels.length > 0 ? t`Edit labels` : t`Add label`;

  return (
    <>
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-busy={isPending || undefined}
              data-task-label-picker=""
              className={cn("-ms-1 text-muted-foreground pointer-coarse:h-11", className)}
            />
          }
        >
          <TagIcon aria-hidden="true" data-icon="inline-start" />
          {triggerName}
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 gap-2 p-2">
          <div className="flex items-center justify-between gap-2 px-1 pt-0.5">
            <span id={`${listId}-title`} className="text-sm font-medium">
              {t`Labels`}
            </span>
            <span className="font-numeric text-xs text-muted-foreground tabular-nums">
              {`${count} / ${MAX_LABELS_PER_TASK}`}
            </span>
          </div>
          {items.length >= SEARCH_FROM ? (
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t`Search`}
              aria-label={t`Search labels`}
              aria-controls={listId}
              autoComplete="off"
              maxLength={40}
            />
          ) : null}
          {empty ? (
            <p role="status" className="px-1 py-2 text-sm text-muted-foreground">
              {empty}
            </p>
          ) : null}
          <ul
            id={listId}
            aria-labelledby={`${listId}-title`}
            aria-busy={labels.isPending || undefined}
            className="-mx-1 grid max-h-72 overflow-y-auto overscroll-contain empty:hidden"
          >
            {shown.map((label) => {
              const checked = draft.includes(label.id);
              const disabled = !checked && atMax;
              return (
                <li key={label.id}>
                  <label
                    title={disabled ? t`A task can have up to 10 labels.` : undefined}
                    className={cn(
                      "flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2 py-1 hover:bg-accent pointer-coarse:min-h-11",
                      disabled && "cursor-not-allowed opacity-50 hover:bg-transparent",
                    )}
                  >
                    <Checkbox
                      checked={checked}
                      disabled={disabled}
                      onCheckedChange={() => setDraft((d) => toggleLabelId(d, label.id))}
                    />
                    <span className="min-w-0 flex-1">
                      <span
                        className={cn(
                          "inline-flex h-6 max-w-full items-center rounded-xl px-2 text-xs font-medium",
                          labelToneClass(label.color),
                        )}
                      >
                        <span className="truncate">{label.name}</span>
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {canManage ? (
            <div className="-mx-2 -mb-2 border-t p-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-start pointer-coarse:h-11"
                onClick={openManage}
              >
                <SettingsIcon aria-hidden="true" data-icon="inline-start" />
                {t`Manage labels`}
              </Button>
            </div>
          ) : null}
        </PopoverContent>
      </Popover>
      {manageMounted ? (
        <Suspense fallback={null}>
          <ManageLabelsDialog
            divisionId={task.division_id}
            open={manageOpen}
            onOpenChange={setManageOpen}
          />
        </Suspense>
      ) : null}
    </>
  );
}
