import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import type { ProjectDetail } from "@/api/generated/model/projectDetail";
import {
  DateRange,
  DivisionName,
  isProjectLate,
  ProjectStatusBadge,
  TaskCount,
} from "@/features/projects/components/project-cells";
import { DetailInfo, DetailInfoLines, type DetailInfoProps } from "@/shared/detail/detail-info";
import type { DetailPeople } from "@/shared/detail/detail-page";
import { PeopleSection } from "@/shared/detail/people-section";
import { ProjectLateHelp } from "@/shared/display/late-help";
import { PersonTime } from "@/shared/display/person-time";
import { PicCell } from "@/shared/display/pic-avatars";
import { ProgressBar } from "@/shared/display/progress-bar";
import { LateBadge } from "@/shared/display/status-badge";
import { completionPercent } from "@/shared/lib/format";
import { useRecordDivisionLookup } from "@/shared/lookups/divisions";

function Property({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 grid-cols-[5.5rem_minmax(0,1fr)] items-start gap-x-2 text-sm/6">
      <dt className="text-muted-foreground [overflow-wrap:anywhere]">{label}</dt>
      <dd className="min-w-0 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

export function ProjectProperties({ project }: { project: ProjectDetail }) {
  const { t } = useLingui();
  const { status, tasks_done: done, tasks_total: total } = project;
  return (
    <dl className="grid grid-cols-1 gap-3" data-slot="project-properties">
      <Property label={t`Status`}>
        {isProjectLate(project) ? (
          <span className="inline-flex items-center gap-1.5">
            <LateBadge />
            <ProjectLateHelp />
          </span>
        ) : (
          <ProjectStatusBadge status={status} />
        )}
      </Property>
      <Property label={t`PIC`}>
        <PicCell people={project.pics} />
      </Property>
      <Property label={t`Dates`}>
        <DateRange start={project.start_date} finish={project.finish_date} />
      </Property>
      <Property label={t`Progress`}>
        <TaskCount labelled done={done} total={total} />
        {total > 0 ? (
          <ProgressBar
            className="mt-1 max-w-64"
            showValue={false}
            value={completionPercent(done, total)}
            label={t`Project progress`}
          />
        ) : null}
      </Property>
      {status === "completed" ? (
        <Property label={t`Completed`}>
          <PersonTime
            name={project.status_changed_by?.name}
            at={project.status_changed_at ?? project.completed_at}
          />
        </Property>
      ) : null}
    </dl>
  );
}

function useProjectSides(project: ProjectDetail, onManage: (() => void) | undefined) {
  const { t } = useLingui();
  const divisions = useRecordDivisionLookup(project.division_id);
  const inRole = (role: "member" | "reviewer") =>
    project.people.filter((person) => person.role === role).map((person) => person.user);
  const people: DetailPeople = {
    id: "project-people-heading",
    members: inRole("member"),
    reviewers: inRole("reviewer"),
    onManage,
  };
  const info: DetailInfoProps = {
    createdBy: project.created_by_user,
    createdAt: project.created_at,
    updatedAt: project.updated_at,
    facts: [
      {
        label: t`Division`,
        value: (
          <DivisionName
            lookup={divisions.data}
            divisionId={project.division_id}
            isPending={divisions.isPending}
          />
        ),
      },
    ],
  };
  return { people, info };
}

interface ProjectSideProps {
  project: ProjectDetail;
  onManagePeople: (() => void) | undefined;
}

export function ProjectPanel({ project, onManagePeople }: ProjectSideProps) {
  const { t } = useLingui();
  const { people, info } = useProjectSides(project, onManagePeople);
  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="grid grid-cols-1 gap-2">
        <h2 className="py-1 text-sm font-semibold">{t`Properties`}</h2>
        <ProjectProperties project={project} />
      </div>
      <PeopleSection {...people} />
      <DetailInfoLines {...info} />
    </div>
  );
}

export function ProjectPeopleAndInfo({ project, onManagePeople }: ProjectSideProps) {
  const { people, info } = useProjectSides(project, onManagePeople);
  return (
    <>
      <PeopleSection {...people} card />
      <DetailInfo {...info} />
    </>
  );
}
