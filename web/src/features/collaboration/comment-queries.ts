import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";

import { useEffect, useRef } from "react";

import { ifMatch } from "@/api/client";
import {
  addTaskFollower,
  createTaskComment,
  deleteTaskComment,
  followTask,
  getGetTaskFollowQueryKey,
  getListTaskFeedQueryKey,
  getListTaskFollowersQueryKey,
  listTaskFeed,
  removeTaskFollower,
  unfollowTask,
  updateTaskComment,
} from "@/api/generated/endpoints/tasks/tasks";
import type { TaskComment } from "@/api/generated/model/taskComment";
import type { TaskFollow } from "@/api/generated/model/taskFollow";
import type { TaskFollowerList } from "@/api/generated/model/taskFollowerList";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";

const commentsOnly = { kind: "comment" } as const;

export function useTaskComments(taskId: string, version: number) {
  const queryClient = useQueryClient();
  const seenVersion = useRef(version);
  useEffect(() => {
    if (seenVersion.current === version) return;
    seenVersion.current = version;
    void queryClient.invalidateQueries({ queryKey: getListTaskFeedQueryKey(taskId) });
  }, [queryClient, taskId, version]);
  return useInfiniteQuery({
    queryKey: [...getListTaskFeedQueryKey(taskId, commentsOnly), "infinite"],
    queryFn: ({ pageParam, signal }) =>
      listTaskFeed(
        taskId,
        { ...commentsOnly, ...(pageParam ? { cursor: pageParam } : {}) },
        { signal },
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
}

function useCommentsRefresh(taskId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: getListTaskFeedQueryKey(taskId) }),
      queryClient.invalidateQueries({ queryKey: getGetTaskFollowQueryKey(taskId) }),
    ]);
}

export function useCreateComment(taskId: string) {
  const refresh = useCommentsRefresh(taskId);
  const create = useIdempotentAction((body: string, key: string) =>
    createTaskComment(taskId, { body }, { "Idempotency-Key": key }),
  );
  return async (body: string) => {
    const comment = await create(body);
    await refresh();
    return comment;
  };
}

export function useUpdateComment(taskId: string) {
  const refresh = useCommentsRefresh(taskId);
  return async (comment: TaskComment, body: string) => {
    const updated = await updateTaskComment(
      taskId,
      comment.id,
      { body },
      { "If-Match": ifMatch(comment.version) },
    );
    await refresh();
    return updated;
  };
}

export function useDeleteComment(taskId: string) {
  const refresh = useCommentsRefresh(taskId);
  return useMutation({
    mutationFn: (comment: TaskComment) =>
      deleteTaskComment(taskId, comment.id, { "If-Match": ifMatch(comment.version) }),
    onSettled: refresh,
  });
}

export function useToggleFollow(taskId: string) {
  const queryClient = useQueryClient();
  const key = getGetTaskFollowQueryKey(taskId);
  return useMutation({
    mutationFn: (follow: boolean) => (follow ? followTask(taskId) : unfollowTask(taskId)),
    onSuccess: (data: TaskFollow) => queryClient.setQueryData(key, data),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({ queryKey: getListTaskFollowersQueryKey(taskId) }),
      ]),
  });
}

export function useSetFollower(taskId: string) {
  const queryClient = useQueryClient();
  const key = getListTaskFollowersQueryKey(taskId);
  return useMutation({
    mutationFn: ({ userId, on }: { userId: string; on: boolean }) =>
      on ? addTaskFollower(taskId, userId) : removeTaskFollower(taskId, userId),
    onSuccess: (data: TaskFollowerList) => queryClient.setQueryData(key, data),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({ queryKey: getGetTaskFollowQueryKey(taskId) }),
      ]),
  });
}
