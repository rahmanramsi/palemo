import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { createIdempotencyKey, isApiError } from "@/api/client";
import {
  addKpiKnowledgeLink,
  getGetKpiQueryKey,
  removeKpiKnowledgeLink,
} from "@/api/generated/endpoints/kpis/kpis";
import { getGetKnowledgeQueryKey } from "@/api/generated/endpoints/knowledge/knowledge";
import {
  addObjectiveKnowledgeLink,
  getGetObjectiveQueryKey,
  removeObjectiveKnowledgeLink,
} from "@/api/generated/endpoints/objectives/objectives";
import {
  addProjectKnowledgeLink,
  getGetProjectQueryKey,
  removeProjectKnowledgeLink,
} from "@/api/generated/endpoints/projects/projects";
import {
  addTaskKnowledgeLink,
  getGetTaskQueryKey,
  removeTaskKnowledgeLink,
} from "@/api/generated/endpoints/tasks/tasks";
import type { KnowledgeLink } from "@/api/generated/model/knowledgeLink";
import type { KnowledgeLinkTargetType } from "@/api/generated/model/knowledgeLinkTargetType";

export interface KnowledgeLinkMutations {
  add: (knowledgeId: string) => Promise<KnowledgeLink>;
  remove: (knowledgeId: string) => Promise<void>;
  isPending: boolean;
}

const api = {
  objective: {
    add: addObjectiveKnowledgeLink,
    remove: removeObjectiveKnowledgeLink,
    key: getGetObjectiveQueryKey,
  },
  kpi: { add: addKpiKnowledgeLink, remove: removeKpiKnowledgeLink, key: getGetKpiQueryKey },
  project: {
    add: addProjectKnowledgeLink,
    remove: removeProjectKnowledgeLink,
    key: getGetProjectQueryKey,
  },
  task: { add: addTaskKnowledgeLink, remove: removeTaskKnowledgeLink, key: getGetTaskQueryKey },
} as const satisfies Record<KnowledgeLinkTargetType, unknown>;

function invalidateAfterLink(
  queryClient: QueryClient,
  targetType: KnowledgeLinkTargetType,
  targetId: string,
  knowledgeId: string,
) {
  const jobs: Promise<unknown>[] = [
    queryClient.invalidateQueries({ queryKey: api[targetType].key(targetId) }),
    queryClient.invalidateQueries({ queryKey: getGetKnowledgeQueryKey(knowledgeId) }),
  ];
  void queryClient.invalidateQueries({
    predicate: (q) => typeof q.queryKey[0] === "string" && q.queryKey[0].endsWith("/activity"),
  });
  if (targetType === "kpi" || targetType === "project") {
    jobs.push(
      queryClient.invalidateQueries({
        predicate: (q) =>
          typeof q.queryKey[0] === "string" && q.queryKey[0].startsWith("/api/v1/tasks/"),
      }),
    );
  }
  return Promise.all(jobs);
}

function isAlreadyUnlinked(error: unknown): boolean {
  return isApiError(error) && error.status === 404;
}

export function useKnowledgeLinkMutations(
  targetType: KnowledgeLinkTargetType,
  targetId: string,
): KnowledgeLinkMutations {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(0);
  const [keys] = useState(() => new Map<string, string>());

  const track = async <T>(work: () => Promise<T>): Promise<T> => {
    setPending((n) => n + 1);
    try {
      return await work();
    } finally {
      setPending((n) => n - 1);
    }
  };

  const add = (knowledgeId: string) =>
    track(async () => {
      const key = keys.get(knowledgeId) ?? createIdempotencyKey();
      keys.set(knowledgeId, key);
      const link = await api[targetType].add(
        targetId,
        { knowledge_id: knowledgeId },
        { "Idempotency-Key": key },
      );
      keys.delete(knowledgeId);
      await invalidateAfterLink(queryClient, targetType, targetId, knowledgeId);
      return link;
    });

  const remove = (knowledgeId: string) =>
    track(async () => {
      try {
        await api[targetType].remove(targetId, knowledgeId);
      } catch (error) {
        if (!isAlreadyUnlinked(error)) throw error;
      }
      await invalidateAfterLink(queryClient, targetType, targetId, knowledgeId);
    });

  return { add, remove, isPending: pending > 0 };
}

export function useLinkKnowledgeToTarget(knowledgeId: string) {
  const queryClient = useQueryClient();
  const [keys] = useState(() => new Map<string, string>());
  return async (targetType: KnowledgeLinkTargetType, targetId: string) => {
    const slot = `${targetType}:${targetId}`;
    const key = keys.get(slot) ?? createIdempotencyKey();
    keys.set(slot, key);
    const link = await api[targetType].add(
      targetId,
      { knowledge_id: knowledgeId },
      { "Idempotency-Key": key },
    );
    keys.delete(slot);
    await invalidateAfterLink(queryClient, targetType, targetId, knowledgeId);
    return link;
  };
}
