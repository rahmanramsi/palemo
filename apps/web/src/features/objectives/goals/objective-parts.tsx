import { useLingui } from "@lingui/react/macro";
import { CalendarCheckIcon, PlusIcon, UsersIcon } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Suspense, type ReactNode } from "react";

import type { ObjectiveDetail } from "@/api/generated/model/objectiveDetail";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button, buttonVariants } from "@/components/ui/button";
import type { ActivityRecordType } from "@/features/audit/components/record-activity";
import { canAddKpi } from "@/features/objectives/can-add-kpi";
import { CoverageText } from "@/features/objectives/components/objective-cells";
import { useGoalActions } from "@/features/objectives/goals/goal-actions-context";
import { useKpiFormLink } from "@/features/objectives/goals/goal-menus";
import { currentYear } from "@/features/objectives/year";
import { PersonLink } from "@/features/people/components/person-link";
import { LoadingStatus } from "@/shared/async/skeletons";
import { LateBadge, StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { initialsOf } from "@/shared/lib/initials";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { cn } from "@/shared/lib/utils";

const RecordActivity = lazyWithRetry(() => import("@/features/audit/components/record-activity"));

export function ObjectiveCoverage({ objective }: { objective: ObjectiveDetail }) {
  const format = useFormat();
  const measured = objective.measured_kpi_count;
  const scored = objective.scored_kpi_count;
  if (measured >= scored) return null;
  return (
    <span>
      <CoverageText
        measured={measured}
        scored={scored}
        weight={format.percent(objective.measured_weight)}
      />
    </span>
  );
}

export function GoalStates({
  year,
  editable,
  late,
}: {
  year: number;
  editable: boolean;
  late: boolean;
}) {
  const { t } = useLingui();
  const closed = year < currentYear();
  if (!closed && !late) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {closed ? (
        <StatusBadge icon={CalendarCheckIcon}>
          {editable ? t`Closed year` : t`Closed year · View only`}
        </StatusBadge>
      ) : null}
      {late ? <LateBadge /> : null}
    </div>
  );
}

export function GoalPeople({
  people,
  divisionId,
}: {
  people: readonly UserSummary[];
  divisionId: string;
}) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
      {people.map((person) => (
        <li key={person.id} className="flex min-w-0 max-w-full items-center gap-2">
          <Avatar size="sm" aria-hidden="true">
            <AvatarFallback className="text-[0.625rem]! font-semibold text-foreground">
              {initialsOf(person.name)}
            </AvatarFallback>
          </Avatar>
          <PersonLink person={{ id: person.id, divisionId }}>{person.name}</PersonLink>
        </li>
      ))}
    </ul>
  );
}

export const peopleOf = (objective: ObjectiveDetail, role: "member" | "reviewer") =>
  objective.people.filter((person) => person.role === role).map((person) => person.user);

export function AddKpiLink({
  objective,
  variant = "outline",
  className,
  children,
}: {
  objective: ObjectiveDetail;
  variant?: "default" | "outline";
  className?: string;
  children?: ReactNode;
}) {
  const { t } = useLingui();
  const link = useKpiFormLink(objective.id);
  if (!canAddKpi(objective)) return null;
  return (
    <Link {...link} className={buttonVariants({ variant, className })}>
      {children ?? (
        <>
          <PlusIcon aria-hidden="true" data-icon="inline-start" />
          {t`Add KPI`}
        </>
      )}
    </Link>
  );
}

export function ManagePeopleButton({
  objective,
  variant,
  className,
}: {
  objective: ObjectiveDetail;
  variant: "outline" | "ghost";
  className?: string;
}) {
  const { t } = useLingui();
  const actions = useGoalActions();
  if (objective.permissions?.can_manage_people !== true) return null;
  return (
    <Button
      variant={variant}
      className={cn(className)}
      onClick={() => actions.managePeople(objective.id)}
    >
      <UsersIcon aria-hidden="true" data-icon="inline-start" />
      {t`Members and reviewers`}
    </Button>
  );
}

export function GoalHistory({
  type,
  id,
  version,
  className,
}: {
  type: ActivityRecordType;
  id: string;
  version: number;
  className?: string;
}) {
  const { t } = useLingui();
  return (
    <section aria-labelledby={`history-of-${id}`} className={cn("grid min-w-0 gap-2", className)}>
      <h3 id={`history-of-${id}`} className="font-sans text-sm font-semibold">
        {t`Activity`}
      </h3>
      <Suspense fallback={<LoadingStatus />}>
        <RecordActivity key={id} type={type} id={id} version={version} />
      </Suspense>
    </section>
  );
}
