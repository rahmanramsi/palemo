import type { DashboardWorkload } from "@/api/generated/model/dashboardWorkload";
import type { DashboardWorkloadPerson } from "@/api/generated/model/dashboardWorkloadPerson";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { orderedPics, type PicPerson } from "@/shared/display/pic-avatars";
import type { DivisionMembers } from "@/shared/lookups/division-members";

export type PersonLoad = DashboardWorkloadPerson & { openTasks: number | null };

export type WorkloadView = {
  workload: DashboardWorkload;
  members: readonly UserSummary[];
  people: PersonLoad[];
  median: number | null;
  most: number;
};

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  const upper = sorted[middle] ?? 0;
  return sorted.length % 2 === 1 ? upper : ((sorted[middle - 1] ?? 0) + upper) / 2;
}

export function workloadView(
  workload: DashboardWorkload,
  members: readonly UserSummary[],
): WorkloadView {
  const open = new Map(members.map((m) => [m.id, m.open_task_count]));
  const people = workload.people
    .map((person) => ({ ...person, openTasks: open.get(person.user.id) ?? null }))
    .toSorted(
      (a, b) =>
        (b.openTasks ?? -1) - (a.openTasks ?? -1) ||
        b.overdue - a.overdue ||
        a.user.name.localeCompare(b.user.name),
    );
  const counts = people.flatMap((p) => p.openTasks ?? []);
  return { workload, members, people, median: median(counts), most: Math.max(1, ...counts) };
}

export function moveCandidates(
  members: readonly UserSummary[],
  pics: readonly { id: string }[],
): UserSummary[] {
  return members
    .filter((m) => !pics.some((p) => p.id === m.id))
    .toSorted(
      (a, b) => (a.open_task_count ?? 0) - (b.open_task_count ?? 0) || a.name.localeCompare(b.name),
    );
}

export function replacedPics(pics: readonly PicPerson[], from: string, to: string): string[] {
  return orderedPics(pics).map((p) => (p.id === from ? to : p.id));
}
