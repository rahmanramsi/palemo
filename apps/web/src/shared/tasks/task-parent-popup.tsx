import { useLingui } from "@lingui/react/macro";
import { keepPreviousData } from "@tanstack/react-query";
import { FolderKanbanIcon, GaugeIcon } from "lucide-react";
import { useRef, useState, type RefObject } from "react";

import { useListKpis } from "@/api/generated/endpoints/kpis/kpis";
import { useListProjects } from "@/api/generated/endpoints/projects/projects";
import { useSession } from "@/app/session";
import {
  Combobox,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
} from "@/components/ui/combobox";
import { todayInZone, useOrgTimeZone } from "@/shared/lib/org-date";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";
import { useIsMobile } from "@/shared/overlays/use-media-query";
import { ListPopup, ListPopupStatus, typedReasons } from "@/shared/pickers/list-popup";
import { OptionLabel } from "@/shared/pickers/option-label";
import type { TaskParent } from "@/shared/tasks/task-parent";
import {
  linkableKpis,
  optionMatches,
  withCurrentFirst,
  type TaskParentOption,
} from "@/shared/tasks/task-parent-options";

const Q_MAX = 100;
const SUGGESTION_LIMIT = 20;
const SEARCH_STALE_MS = 30_000;
const NONE_ID = "";
const ANY_YEAR = 0;

type Option = { id: string; name: string; parent: TaskParent };

export type TaskParentPopupProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  divisionId: string;
  value: TaskParent;
  onPick: (parent: TaskParent) => void;
  triggerRef: RefObject<HTMLElement | null>;
};

const optionId = (parent: TaskParent) =>
  parent.kind === "standalone" ? NONE_ID : `${parent.kind}:${parent.id}`;

function toOption(parent: TaskParent, noneText: string): Option {
  return {
    id: optionId(parent),
    name: parent.kind === "standalone" ? noneText : parent.name,
    parent,
  };
}

function TaskParentList({
  title,
  divisionId,
  value,
  onChoose,
  onDismiss,
  inputRef,
}: Pick<TaskParentPopupProps, "title" | "divisionId" | "value"> & {
  onChoose: (parent: TaskParent) => void;
  onDismiss: () => void;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const { t } = useLingui();
  const { tenantRole } = useSession();
  const timeZone = useOrgTimeZone();
  const mobile = useIsMobile();
  const [input, setInput] = useState("");
  const typed = input.trim().slice(0, Q_MAX);
  const q = useDebouncedValue(typed);
  const projects = useListProjects(
    {
      division_id: divisionId,
      status: ["active"],
      fields: "compact",
      sort: "name",
      limit: SUGGESTION_LIMIT,
      ...(q ? { q } : {}),
    },
    { query: { placeholderData: keepPreviousData, staleTime: SEARCH_STALE_MS } },
  );
  const kpis = useListKpis(
    { division_id: divisionId, limit: SUGGESTION_LIMIT, ...(q ? { q } : {}) },
    { query: { placeholderData: keepPreviousData, staleTime: SEARCH_STALE_MS } },
  );
  const error = projects.error ?? kpis.error;
  const pending = !error && (projects.isPending || kpis.isPending);
  const ready = !pending && !error;
  const settling = typed !== q || projects.isPlaceholderData || kpis.isPlaceholderData;
  const fromYear = tenantRole === "admin" ? ANY_YEAR : Number(todayInZone(timeZone).slice(0, 4));
  const searching = typed !== "";
  const foundProjects: TaskParentOption[] = (projects.data?.items ?? []).map((p) => ({
    parent: { kind: "project", id: p.id, name: p.name, divisionId: p.division_id },
  }));
  const foundKpis = linkableKpis(kpis.data?.items ?? [], fromYear);
  const shown = (found: TaskParentOption[]) => {
    if (!ready) return [];
    return settling ? found.filter((option) => optionMatches(option, typed)) : found;
  };
  const groups = [
    {
      kind: "project" as const,
      label: t`Projects`,
      Icon: FolderKanbanIcon,
      options: withCurrentFirst(value, "project", shown(foundProjects), searching),
    },
    {
      kind: "kpi" as const,
      label: t`KPIs`,
      Icon: GaugeIcon,
      options: withCurrentFirst(value, "kpi", shown(foundKpis), searching),
    },
  ].filter((group) => group.options.length > 0);
  const loading = pending || (settling && !error && groups.length === 0);
  const noneText = t`None`;
  const none = toOption({ kind: "standalone" }, noneText);
  const options = [
    ...(searching ? [] : [none]),
    ...groups.flatMap((group) => group.options.map((o) => toOption(o.parent, noneText))),
  ];
  const itemClass = mobile ? "min-h-11 pointer-coarse:min-h-11" : undefined;

  return (
    <div
      data-base-ui-swipe-ignore=""
      className="flex min-h-0 flex-1 flex-col gap-2"
      data-task-parent-list=""
    >
      <Combobox<Option>
        inline
        open
        filter={null}
        items={options}
        value={toOption(value, noneText)}
        onValueChange={(next) => {
          if (next) onChoose(next.parent);
        }}
        onOpenChange={(next) => {
          if (!next) onDismiss();
        }}
        inputValue={input}
        onInputValueChange={(next, details) => {
          if (typedReasons.includes(details.reason)) setInput(next);
        }}
        itemToStringLabel={(o) => o.name}
        itemToStringValue={(o) => o.id}
        isItemEqualToValue={(a, b) => a.id === b.id}
      >
        <ComboboxInput
          ref={inputRef}
          aria-label={title}
          placeholder={t`Search by name`}
          maxLength={Q_MAX}
          autoComplete="off"
          enterKeyHint="search"
          showTrigger={false}
          className="w-full shrink-0"
        />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <ComboboxList
            aria-busy={projects.isFetching || kpis.isFetching || undefined}
            className="max-h-none overflow-visible p-0"
          >
            {searching ? null : (
              <ComboboxItem value={none} className={itemClass} data-task-parent-option="none">
                <OptionLabel label={noneText} />
              </ComboboxItem>
            )}
            {groups.map(({ kind, label, Icon, options: listed }) => (
              <ComboboxGroup key={kind}>
                <ComboboxLabel>{label}</ComboboxLabel>
                {listed.map(({ parent, detail }) => (
                  <ComboboxItem
                    key={parent.id}
                    value={toOption(parent, noneText)}
                    className={itemClass}
                    data-task-parent-option={optionId(parent)}
                  >
                    <Icon aria-hidden="true" className="text-muted-foreground" />
                    <OptionLabel label={<bdi>{parent.name}</bdi>} detail={detail} />
                  </ComboboxItem>
                ))}
              </ComboboxGroup>
            ))}
          </ComboboxList>
          <ListPopupStatus
            loading={loading}
            error={error}
            onRetry={() => {
              void projects.refetch();
              void kpis.refetch();
            }}
            emptyText={searching && groups.length === 0 ? t`No matches` : null}
          />
        </div>
      </Combobox>
    </div>
  );
}

export default function TaskParentPopup({
  open,
  onOpenChange,
  title,
  divisionId,
  value,
  onPick,
  triggerRef,
}: TaskParentPopupProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const dismiss = () => {
    if (open) onOpenChange(false);
  };
  return (
    <ListPopup
      open={open}
      onDismiss={dismiss}
      title={title}
      triggerRef={triggerRef}
      inputRef={inputRef}
      contentRef={contentRef}
    >
      <TaskParentList
        title={title}
        divisionId={divisionId}
        value={value}
        onChoose={(parent) => {
          if (!open) return;
          onPick(parent);
          onOpenChange(false);
        }}
        onDismiss={dismiss}
        inputRef={inputRef}
      />
    </ListPopup>
  );
}
