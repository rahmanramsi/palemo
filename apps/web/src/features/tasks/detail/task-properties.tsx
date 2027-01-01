import { useLingui } from "@lingui/react/macro";
import {
  CalendarIcon,
  FolderKanbanIcon,
  PlusIcon,
  TagIcon,
  UserCheckIcon,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TaskRecurrenceValue } from "@/features/tasks/components/task-recurrence-line";
import { TaskReviewerValue, useReviewerLabel } from "@/features/tasks/components/task-reviewer";
import { TaskStatusControl } from "@/features/tasks/components/task-status-control";
import { PickerStartContext } from "@/features/tasks/detail/picker-start";
import {
  addableProperties,
  hasProperty,
  type OptionalProperty,
} from "@/features/tasks/detail/property-model";
import { DateControl } from "@/features/tasks/inline/date-control";
import { PartOfControl } from "@/features/tasks/inline/part-of-control";
import { PicControl } from "@/features/tasks/inline/pic-control";
import { PriorityControl } from "@/features/tasks/inline/priority-control";
import { useTaskSaving } from "@/features/tasks/inline/use-direct-save";
import { isClosedStatus } from "@/features/tasks/labels";
import { LabelChips } from "@/features/tasks/labels/label-chips";
import { LabelPicker } from "@/features/tasks/labels/label-picker";
import { TaskParentLink } from "@/features/tasks/subtasks/task-parent-link";
import { DueDate } from "@/shared/display/due-date";
import { taskPriorityIcons } from "@/shared/display/task-priority-icons";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

type Layout = "panel" | "compact";
type Property = { id: string; label: string; value: ReactNode };

function StartDateValue({ task, label }: { task: TaskDetail; label: string }) {
  const { t } = useLingui();
  const format = useFormat();
  return (
    <DateControl task={task} field="start_date" label={label}>
      {task.start_date ? (
        <span className="font-numeric whitespace-nowrap tabular-nums">
          {format.date(task.start_date)}
        </span>
      ) : (
        <span className="text-muted-foreground">{t`None`}</span>
      )}
    </DateControl>
  );
}

function useOptionalProperties(task: TaskDetail): Record<OptionalProperty, Property> {
  const { t } = useLingui();
  const reviewerLabel = useReviewerLabel(task);
  const startLabel = t`Start date`;
  return {
    labels: {
      id: "labels",
      label: t`Labels`,
      value: (
        <div data-slot="task-labels" className="flex min-w-0 flex-wrap items-center gap-1">
          <LabelChips labels={task.labels} />
          <LabelPicker task={task} />
        </div>
      ),
    },
    start_date: {
      id: "start_date",
      label: startLabel,
      value: <StartDateValue task={task} label={startLabel} />,
    },
    priority: { id: "priority", label: t`Priority`, value: <PriorityControl task={task} /> },
    reviewers: {
      id: "reviewers",
      label: reviewerLabel,
      value: <TaskReviewerValue task={task} />,
    },
    part_of: { id: "part_of", label: t`KPI or project`, value: <PartOfControl task={task} /> },
  };
}

const propertyIcons: Record<OptionalProperty, LucideIcon> = {
  labels: TagIcon,
  start_date: CalendarIcon,
  priority: taskPriorityIcons.high,
  reviewers: UserCheckIcon,
  part_of: FolderKanbanIcon,
};

const controlBox =
  "[&_[aria-haspopup]]:-my-1.5 [&_[aria-haspopup]]:min-h-8 [&_[aria-haspopup]]:max-w-[calc(100%+var(--spacing))] [&_[aria-haspopup]]:border-y-0 [&_[aria-haspopup]:not([data-task-date-control])]:py-0 [&_[aria-haspopup]]:text-[0.8125rem]/5 pointer-coarse:[&_[aria-haspopup]]:-my-3 pointer-coarse:[&_[aria-haspopup]]:min-h-11 [&>span]:max-w-[calc(100%+var(--spacing))]";
const alignedControls =
  "[&>span:has([aria-haspopup])]:w-full [&_[aria-haspopup]:not([data-task-label-picker]):not([data-task-part-of-control=linked])]:w-full [&_[aria-haspopup]:not([data-task-label-picker]):not([data-task-part-of-control=linked])]:justify-between";

function PropertyRow({
  property,
  layout,
  children,
}: {
  property: Property;
  layout: Layout;
  children?: ReactNode;
}) {
  return (
    <div
      data-task-property={property.id}
      className={cn(
        "min-w-0 text-[0.8125rem]/5",
        layout === "panel"
          ? "grid grid-cols-[4.25rem_minmax(0,1fr)] items-start gap-x-1"
          : "flex max-w-full items-start gap-x-1.5",
      )}
    >
      <dt className="shrink-0 py-1.5 text-muted-foreground">{property.label}</dt>
      <dd
        className={cn(
          "flex min-h-8 min-w-0 flex-wrap items-center py-1 [overflow-wrap:anywhere]",
          controlBox,
          layout === "panel" && alignedControls,
        )}
      >
        {children ?? property.value}
      </dd>
    </div>
  );
}

export function TaskProperties({ task, layout }: { task: TaskDetail; layout: Layout }) {
  const { t } = useLingui();
  const optional = useOptionalProperties(task);
  const saving = useTaskSaving(task.id);
  const addRef = useRef<HTMLButtonElement>(null);
  const [added, setAdded] = useState<{ property: OptionalProperty; open: boolean } | null>(null);
  const start = useMemo(
    () => ({
      onClosed: () => setAdded((current) => (current ? { ...current, open: false } : null)),
    }),
    [],
  );
  const opened = added && (added.open || saving) ? added.property : null;
  if (added !== null && opened === null) setAdded(null);
  useEffect(() => {
    if (!opened) return;
    const focusAddButton = () => addRef.current?.focus();
    return () => {
      const active = document.activeElement;
      if (!active || active === document.body) focusAddButton();
    };
  }, [opened]);
  const dueLabel = t`Due`;
  const shown: Property[] = [
    { id: "status", label: t`Status`, value: <TaskStatusControl task={task} /> },
    { id: "pic", label: t`PIC`, value: <PicControl task={task} bare /> },
    {
      id: "due_date",
      label: dueLabel,
      value: (
        <DateControl task={task} field="due_date" label={dueLabel}>
          <DueDate
            dueDate={task.due_date}
            closed={isClosedStatus(task.status)}
            stacked={layout === "panel"}
            label={false}
          />
        </DateControl>
      ),
    },
    ...(task.review_required ? [{ id: "review", label: t`Review`, value: t`Required` }] : []),
    ...(["reviewers", "priority", "start_date", "labels", "part_of"] as const)
      .filter((p) => hasProperty(task, p) || p === opened)
      .map((p) => optional[p]),
    ...(task.parent
      ? [
          {
            id: "parent",
            label: t`Parent`,
            value: <TaskParentLink parent={task.parent} />,
          },
        ]
      : []),
    ...(task.recurrence
      ? [
          {
            id: "recurrence",
            label: t`Repeats`,
            value: <TaskRecurrenceValue recurrence={task.recurrence} />,
          },
        ]
      : []),
  ];
  const addable = addableProperties(task).filter((p) => p !== opened);
  return (
    <div className="grid min-w-0 grid-cols-1 justify-items-start" data-slot="task-properties">
      <dl
        className={cn(
          "min-w-0",
          layout === "panel" ? "grid w-full" : "flex max-w-full flex-wrap items-start gap-x-4",
        )}
      >
        {shown.map((property) => (
          <PropertyRow key={property.id} property={property} layout={layout}>
            {property.id === opened ? (
              <PickerStartContext value={start}>{property.value}</PickerStartContext>
            ) : undefined}
          </PropertyRow>
        ))}
      </dl>
      {addable.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                ref={addRef}
                type="button"
                variant="ghost"
                size="sm"
                className="-ms-1.5 text-muted-foreground pointer-coarse:h-11"
                data-task-add-property=""
              />
            }
          >
            <PlusIcon aria-hidden="true" data-icon="inline-start" />
            {t`Add property`}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-52">
            {addable.map((property) => {
              const Icon = propertyIcons[property];
              return (
                <DropdownMenuItem
                  key={property}
                  onClick={() => setAdded({ property, open: true })}
                  className="pointer-coarse:min-h-11"
                >
                  <Icon aria-hidden="true" className="text-muted-foreground" />
                  {optional[property].label}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}
