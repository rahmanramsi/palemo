import type { Query, QueryClient } from "@tanstack/react-query";

import { isApiError } from "@/api/client";
import {
  getGetTaskQueryOptions,
  getListTasksQueryKey,
} from "@/api/generated/endpoints/tasks/tasks";
import type { Me } from "@/api/generated/model/me";
import type { Task } from "@/api/generated/model/task";
import { meQueryKey } from "@/api/me-session";
import { mayHoldNow, mayReceive, taskInList } from "@/app/realtime/task-lists";
import { refetchForTasks } from "@/shared/lib/changed-tasks";

const FEW_LISTS = 2;

type Found = Task | "gone" | "unknown";

const isGone = (error: unknown) =>
  isApiError(error) && (error.status === 404 || error.status === 403);

async function readTask(client: QueryClient, id: string, since: number): Promise<Found> {
  try {
    return await client.fetchQuery({
      ...getGetTaskQueryOptions(id),
      staleTime: Date.now() - since,
    });
  } catch (error) {
    return isGone(error) ? "gone" : "unknown";
  }
}

function reload(
  client: QueryClient,
  ids: ReadonlySet<string>,
  lists: readonly Query[],
): Promise<void> {
  let done = Promise.resolve();
  if (lists.length === 0) return done;
  const wanted = new Set(lists);
  refetchForTasks(ids, () => {
    done = client.refetchQueries({ type: "active", predicate: (query) => wanted.has(query) });
  });
  return done;
}

export async function reloadTaskLists(
  client: QueryClient,
  ids: ReadonlySet<string>,
  postpone: () => boolean,
): Promise<void> {
  const since = Date.now();
  const queryKey = getListTasksQueryKey();
  void client.invalidateQueries({ queryKey, refetchType: "none" });
  const lists = client
    .getQueryCache()
    .findAll({ queryKey, type: "active" })
    .filter((query) => !query.isDisabled());
  const holders = lists.filter((query) => mayHoldNow(query.queryKey, query.state.data, ids));
  const others = lists.filter((query) => !holders.includes(query));
  if (others.length <= FEW_LISTS) return reload(client, ids, lists);

  await reload(client, ids, holders);
  if (postpone()) return;
  const fresh = holders.filter((query) => query.state.dataUpdatedAt >= since);
  const found: Found[] = [];
  const missing: string[] = [];
  for (const id of ids) {
    const task = fresh.map((query) => taskInList(query.state.data, id)).find(Boolean);
    if (task) found.push(task);
    else missing.push(id);
  }
  if (missing.length + 1 >= others.length) return reload(client, ids, others);
  found.push(...(await Promise.all(missing.map((id) => readTask(client, id, since)))));
  if (postpone()) return;
  const viewerId = client.getQueryData<Me>(meQueryKey())?.user.id;
  const receivers = others.filter((query) =>
    found.some(
      (task) =>
        task === "unknown" || (task !== "gone" && mayReceive(query.queryKey, task, viewerId)),
    ),
  );
  return reload(client, ids, receivers);
}
