import { useListKpis } from "@/api/generated/endpoints/kpis/kpis";
import { useListObjectives } from "@/api/generated/endpoints/objectives/objectives";
import { useListProjects } from "@/api/generated/endpoints/projects/projects";
import { useListTasks } from "@/api/generated/endpoints/tasks/tasks";
import type { KnowledgeLinkTargetType } from "@/api/generated/model/knowledgeLinkTargetType";
import { REMOTE_LIMIT, type RemoteOption } from "@/shared/pickers/remote-select";

const KPI_SCAN_LIMIT = 100;
const OBJECTIVE_SCAN_LIMIT = 100;
const SEARCH_STALE_MS = 30_000;

function matches(text: string, q: string): boolean {
  return q === "" || text.toLocaleLowerCase().includes(q.toLocaleLowerCase());
}

export function useLinkableTargets({
  type,
  q,
  open,
  divisionId,
  excludeIds,
}: {
  type: KnowledgeLinkTargetType;
  q: string;
  open: boolean;
  divisionId: string;
  excludeIds: ReadonlySet<string>;
}): { options: RemoteOption[] | undefined; isFetching: boolean; error: unknown } {
  const query = (active: boolean) => ({
    query: { enabled: open && active, staleTime: SEARCH_STALE_MS },
  });
  const ownKpis = useListKpis({ pic_id: "me", limit: KPI_SCAN_LIMIT }, query(type === "kpi"));
  const divisionKpis = useListKpis(
    { division_id: divisionId, limit: KPI_SCAN_LIMIT },
    { query: { ...query(type === "kpi").query, retry: false } },
  );
  const projects = useListProjects(
    { status: "active", limit: REMOTE_LIMIT, ...(q ? { q } : {}) },
    query(type === "project"),
  );
  const tasks = useListTasks({ limit: REMOTE_LIMIT, ...(q ? { q } : {}) }, query(type === "task"));
  const objectives = useListObjectives(
    { division_id: divisionId, limit: OBJECTIVE_SCAN_LIMIT },
    query(type === "objective"),
  );

  const keep = (id: string) => !excludeIds.has(id);
  switch (type) {
    case "kpi": {
      const unreadableDivisionCountsAsEmpty = divisionKpis.data ?? divisionKpis.error;
      const loaded = ownKpis.data && unreadableDivisionCountsAsEmpty;
      const seen = new Set<string>();
      const options = loaded
        ? [...(ownKpis.data?.items ?? []), ...(divisionKpis.data?.items ?? [])]
            .filter(({ kpi }) => {
              if (seen.has(kpi.id)) return false;
              seen.add(kpi.id);
              return kpi.permissions?.can_link_knowledge === true && keep(kpi.id);
            })
            .filter(({ kpi, objective }) => matches(`${kpi.name} ${objective.name}`, q))
            .slice(0, REMOTE_LIMIT)
            .map(({ kpi, objective }) => ({
              value: kpi.id,
              label: `${kpi.name} · ${objective.name} ${objective.year}`,
            }))
        : undefined;
      return {
        options,
        isFetching: ownKpis.isFetching || divisionKpis.isFetching,
        error: ownKpis.error,
      };
    }
    case "project":
      return {
        options: projects.data?.items
          .filter((p) => p.permissions?.can_link_knowledge === true && keep(p.id))
          .map((p) => ({ value: p.id, label: p.name })),
        isFetching: projects.isFetching,
        error: projects.error,
      };
    case "task":
      return {
        options: tasks.data?.items
          .filter((task) => task.permissions?.can_link_knowledge === true && keep(task.id))
          .map((task) => ({ value: task.id, label: task.title })),
        isFetching: tasks.isFetching,
        error: tasks.error,
      };
    case "objective":
      return {
        options: objectives.data?.items
          .filter((o) => o.permissions?.can_edit === true && keep(o.id))
          .filter((o) => matches(o.name, q))
          .slice(0, REMOTE_LIMIT)
          .map((o) => ({ value: o.id, label: `${o.name} · ${o.year}` })),
        isFetching: objectives.isFetching,
        error: objectives.error,
      };
  }
}
