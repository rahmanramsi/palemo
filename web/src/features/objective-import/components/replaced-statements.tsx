import { useLingui } from "@lingui/react/macro";
import { useQueries } from "@tanstack/react-query";

import {
  getListObjectivesQueryKey,
  listObjectives,
} from "@/api/generated/endpoints/objectives/objectives";
import type { Division } from "@/api/generated/model/division";
import type { ImportRow } from "@/api/generated/model/importRow";
import { useFormat } from "@/shared/lib/format";

const LINKED_OBJECTIVES_COUNT_CAP = 100;

export type Replacement = {
  key: string;
  entity: "vision" | "mission";
  number: number | null;
  missionId: string | null;
  current: string | null;
  next: string;
};

function storedText(text: string | null | undefined): string | null {
  return text && text.trim() !== "" ? text : null;
}

export function replacementsOf(rows: readonly ImportRow[], division: Division | undefined) {
  const out: Replacement[] = [];
  for (const r of rows) {
    if (r.status !== "update") continue;
    if (r.entity === "vision") {
      const current = storedText(r.previous_name ?? division?.vision);
      if (current === null) continue;
      out.push({
        key: r.key,
        entity: "vision",
        number: null,
        missionId: null,
        current,
        next: r.name,
      });
    } else if (r.entity === "mission") {
      const n = Number(r.key.split(":")[1]);
      const mission = division?.missions.find((m) => m.id === r.id);
      const current = storedText(r.previous_name ?? mission?.text);
      if (current === null) continue;
      out.push({
        key: r.key,
        entity: "mission",
        number: Number.isFinite(n) ? n : (mission?.number ?? null),
        missionId: r.id,
        current,
        next: r.name,
      });
    }
  }
  return out;
}

export function useLinkedObjectiveCounts(divisionId: string, replacements: readonly Replacement[]) {
  const ids = replacements.flatMap((r) => (r.missionId ? [r.missionId] : []));
  return useQueries({
    queries: ids.map((missionId) => {
      const params = {
        division_id: divisionId,
        mission_id: missionId,
        limit: LINKED_OBJECTIVES_COUNT_CAP,
      };
      return {
        queryKey: getListObjectivesQueryKey(params),
        queryFn: ({ signal }: { signal: AbortSignal }) => listObjectives(params, { signal }),
        staleTime: 30_000,
      };
    }),
    combine: (results) => {
      const counts = new Map<string, { count: number; more: boolean }>();
      results.forEach((q, i) => {
        const id = ids[i];
        if (id && q.data) {
          counts.set(id, { count: q.data.items.length, more: q.data.next_cursor !== null });
        }
      });
      return counts;
    },
  });
}

export function useReplacementLabels() {
  const { t } = useLingui();
  const format = useFormat();
  return {
    name: (r: Replacement) => {
      if (r.entity === "vision") return t`Vision`;
      const n = r.number;
      return n === null ? t`Mission` : t`Mission ${n}`;
    },
    linked: (c: { count: number; more: boolean } | undefined) => {
      if (!c) return null;
      const n = c.more ? `${format.number(c.count)}+` : format.number(c.count);
      return t`Objectives linked ${n}`;
    },
  };
}

export function ReplacedStatements({
  replacements,
  counts,
}: {
  replacements: readonly Replacement[];
  counts: Map<string, { count: number; more: boolean }>;
}) {
  const { t } = useLingui();
  const labels = useReplacementLabels();
  return (
    <section aria-labelledby="import-replaced-heading" className="grid max-w-3xl gap-2">
      <h3 id="import-replaced-heading" className="font-heading text-base font-semibold">
        {t`Replaced text`}
      </h3>
      <ul className="grid gap-2">
        {replacements.map((r) => {
          const linked = r.missionId ? labels.linked(counts.get(r.missionId)) : null;
          return (
            <li
              key={r.key}
              className="grid gap-2 rounded-xl border border-status-warning/40 bg-card p-3 text-sm"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="font-medium">{labels.name(r)}</span>
                {linked ? (
                  <span className="font-numeric text-xs text-muted-foreground tabular-nums">
                    {linked}
                  </span>
                ) : null}
              </div>
              <dl className="grid gap-2 md:grid-cols-2">
                <div className="grid min-w-0 content-start gap-0.5">
                  <dt className="text-xs text-muted-foreground">{t`Current`}</dt>
                  <dd className="[overflow-wrap:anywhere] text-muted-foreground line-through decoration-muted-foreground/60">
                    {r.current ?? "–"}
                  </dd>
                </div>
                <div className="grid min-w-0 content-start gap-0.5">
                  <dt className="text-xs text-muted-foreground">{t`From file`}</dt>
                  <dd className="[overflow-wrap:anywhere]">{r.next}</dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
