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
import { PersonInitials } from "@/shared/display/person-initials";
import { TaskStatusIcon, taskStatusLabels } from "@/shared/display/task-status";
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

function useFilterProjects(divisionId: string, enabled: boolean) {
  return useListProjects(
    { division_id: divisionId, sort: "name", limit: FILTER_PROJECTS_LIMIT },
    { query: { enabled: enabled && Boolean(divisionId), staleTime: 60_000 } },
  );
}

export function ProjectFilterField({
  value,
  divisionId,
}: {
  value: string | undefined;
  divisionId: string;
}) {
  const { t } = useLingui();
  const list = useListSearch();
  const projects = useFilterProjects(divisionId, true);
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
        ...(meId
          ? [{ value: meId, label: t`Me`, mark: <PersonInitials name={me?.user.name ?? ""} /> }]
          : []),
        { value: PIC_NONE, label: t`No PIC`, mark: <PersonInitials name={null} /> },
        ...others.map((p) => ({
          value: p.id,
          label: p.name,
          mark: <PersonInitials name={p.name} />,
        })),
      ]}
      onChange={(pic) => list.setFilters({ pic }, { replace: true })}
    />
  );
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
      options={statuses.map((s) => ({
        value: s,
        label: i18n._(taskStatusLabels[s]),
        mark: <TaskStatusIcon status={s} />,
      }))}
      onChange={(status) => list.setFilters({ status }, { replace: true })}
    />
  );
}
