import { useLingui } from "@lingui/react/macro";
import { useQueries } from "@tanstack/react-query";
import { useId } from "react";

import { useListProjects } from "@/api/generated/endpoints/projects/projects";
import type { TaskStatus } from "@/api/generated/model/taskStatus";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { useSession } from "@/app/session";
import { PIC_NONE } from "@/features/tasks/filters/filter-model";
import { LabelFilter } from "@/features/tasks/labels/label-filter";
import { divisionLabelsQueryOptions } from "@/features/tasks/labels/queries";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { taskStatusLabels } from "@/shared/display/task-status";
import { SelectField } from "@/shared/forms/select-field";
import { useLingui as useLinguiRuntime } from "@lingui/react";

export const FILTER_PROJECTS_LIMIT = 100;

export function LabelFilterField({
  divisionIds,
  value,
}: {
  divisionIds: readonly string[];
  value: string | undefined;
}) {
  const { t } = useLingui();
  const list = useListSearch();
  const labelId = useId();
  return (
    <div className="grid gap-1.5">
      <span id={labelId} className="text-sm font-medium">
        {t`Label`}
      </span>
      <LabelFilter
        divisionIds={divisionIds}
        value={value}
        onChange={(label) => list.setFilters({ label }, { replace: true })}
        className="sm:w-full sm:max-w-none"
      />
    </div>
  );
}

export function useLabelName(divisionIds: readonly string[], labelId: string | undefined) {
  const ids = labelId ? [...new Set(divisionIds)] : [];
  const results = useQueries({ queries: ids.map((id) => divisionLabelsQueryOptions(id)) });
  if (!labelId) return undefined;
  for (const r of results) {
    const found = r.data?.items.find((l) => l.id === labelId);
    if (found) return found.name;
  }
  return results.some((r) => r.isPending) ? "…" : undefined;
}

function useFilterProjects(enabled: boolean) {
  return useListProjects(
    { sort: "name", limit: FILTER_PROJECTS_LIMIT },
    { query: { enabled, staleTime: 60_000 } },
  );
}

export function ProjectFilterField({ value }: { value: string | undefined }) {
  const { t } = useLingui();
  const list = useListSearch();
  const projects = useFilterProjects(true);
  return (
    <SelectField<string>
      label={t`Project`}
      value={value}
      allLabel={t`All projects`}
      searchable
      loading={projects.isPending}
      options={(projects.data?.items ?? []).map((p) => ({ value: p.id, label: p.name }))}
      onChange={(project) => list.setFilters({ project }, { replace: true })}
    />
  );
}

export function useProjectName(projectId: string | undefined) {
  const projects = useFilterProjects(Boolean(projectId));
  if (!projectId) return undefined;
  return (
    projects.data?.items.find((p) => p.id === projectId)?.name ??
    (projects.isPending ? "…" : undefined)
  );
}

export function PicFilterField({
  value,
  people,
}: {
  value: string | undefined;
  people: readonly UserSummary[];
}) {
  const { t } = useLingui();
  const list = useListSearch();
  const { me } = useSession();
  const meId = me?.user.id;
  const others = people.filter((p) => p.id !== meId);
  return (
    <SelectField<string>
      label={t`PIC`}
      value={value}
      allLabel={t`Everyone`}
      searchable={others.length > 6}
      options={[
        ...(meId ? [{ value: meId, label: t`Me` }] : []),
        { value: PIC_NONE, label: t`No PIC` },
        ...others.map((p) => ({ value: p.id, label: p.name })),
      ]}
      onChange={(pic) => list.setFilters({ pic }, { replace: true })}
    />
  );
}

export function usePicName(value: string | undefined, people: readonly UserSummary[]) {
  const { t } = useLingui();
  const { me } = useSession();
  if (!value) return undefined;
  if (value === PIC_NONE) return t`No PIC`;
  if (value === me?.user.id) return t`Me`;
  return people.find((p) => p.id === value)?.name;
}

export function StatusFilterField({
  value,
  statuses,
}: {
  value: TaskStatus | undefined;
  statuses: readonly TaskStatus[];
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const list = useListSearch();
  return (
    <SelectField<TaskStatus>
      label={t`Status`}
      value={value}
      allLabel={t`All statuses`}
      options={statuses.map((s) => ({ value: s, label: i18n._(taskStatusLabels[s]) }))}
      onChange={(status) => list.setFilters({ status }, { replace: true })}
    />
  );
}

export function DivisionFilterField({
  value,
  options,
}: {
  value: string | undefined;
  options: readonly { id: string; name: string }[];
}) {
  const { t } = useLingui();
  const list = useListSearch();
  return (
    <SelectField<string>
      label={t`Division`}
      value={value}
      allLabel={t`All divisions`}
      searchable={options.length > 6}
      options={options.map((d) => ({ value: d.id, label: d.name }))}
      onChange={(division) => list.setFilters({ division, label: undefined }, { replace: true })}
    />
  );
}
