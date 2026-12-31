import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";

import { ifMatch, isNotFoundError } from "@/api/client";
import {
  createKnowledgeComment,
  createKnowledgeCommentReply,
  deleteKnowledgeComment,
  getGetKnowledgeQueryKey,
  getListKnowledgeCommentsQueryKey,
  listKnowledgeComments,
  reopenKnowledgeComment,
  resolveKnowledgeComment,
  updateKnowledgeComment,
} from "@/api/generated/endpoints/knowledge/knowledge";
import type { KnowledgeComment } from "@/api/generated/model/knowledgeComment";
import type { KnowledgeCommentCreate } from "@/api/generated/model/knowledgeCommentCreate";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { invalidateKnowledgeLists } from "@/features/knowledge/queries";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";

const PAGE_SIZE = 100;
const MOST_PAGES = 5;

export type CommentThread = { comment: KnowledgeComment; replies: KnowledgeComment[] };

export type LoadedComments = { askedAt: number; items: KnowledgeComment[] };

export function threadsOf(items: readonly KnowledgeComment[]): CommentThread[] {
  const threads = new Map<string, CommentThread>();
  for (const comment of items) {
    if (comment.parent_id === null) threads.set(comment.id, { comment, replies: [] });
  }
  for (const reply of items) {
    if (reply.parent_id !== null) threads.get(reply.parent_id)?.replies.push(reply);
  }
  return [...threads.values()];
}

function commentsKey(knowledgeId: string) {
  return [...getListKnowledgeCommentsQueryKey(knowledgeId), "all"];
}

async function readComments(knowledgeId: string, signal: AbortSignal): Promise<LoadedComments> {
  const askedAt = Date.now();
  const items: KnowledgeComment[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MOST_PAGES; page++) {
    const params: { limit: number; cursor?: string } = { limit: PAGE_SIZE };
    if (cursor !== null) params.cursor = cursor;
    const list = await listKnowledgeComments(knowledgeId, params, { signal });
    items.push(...list.items);
    cursor = list.next_cursor ?? null;
    if (cursor === null) break;
  }
  return { askedAt, items };
}

export function useDocumentCommentList(knowledgeId: string, enabled: boolean) {
  return useQuery({
    queryKey: commentsKey(knowledgeId),
    queryFn: ({ signal }) => readComments(knowledgeId, signal),
    enabled,
  });
}

function changeComments(
  queryClient: QueryClient,
  knowledgeId: string,
  change: (items: KnowledgeComment[]) => KnowledgeComment[],
) {
  queryClient.setQueryData<LoadedComments>(
    commentsKey(knowledgeId),
    (loaded) => loaded && { ...loaded, items: change(loaded.items) },
  );
  void queryClient.invalidateQueries({ queryKey: commentsKey(knowledgeId) });
  void invalidateKnowledgeLists(queryClient);
}

export function storeOpenCommentCount(
  queryClient: QueryClient,
  knowledgeId: string,
  count: number,
) {
  queryClient.setQueryData<KnowledgeDetail>(getGetKnowledgeQueryKey(knowledgeId), (item) =>
    item && item.open_comment_count !== count ? { ...item, open_comment_count: count } : item,
  );
}

export function useCommentActions(knowledgeId: string) {
  const queryClient = useQueryClient();
  const change = (next: (items: KnowledgeComment[]) => KnowledgeComment[]) =>
    changeComments(queryClient, knowledgeId, next);
  const add = (comment: KnowledgeComment) =>
    change((items) => [...items.filter(({ id }) => id !== comment.id), comment]);
  const replace = (comment: KnowledgeComment) =>
    change((items) => items.map((item) => (item.id === comment.id ? comment : item)));
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: commentsKey(knowledgeId) }, { cancelRefetch: true });

  const sendComment = useIdempotentAction((body: KnowledgeCommentCreate, key: string) =>
    createKnowledgeComment(knowledgeId, body, { "Idempotency-Key": key }),
  );
  const sendReply = useIdempotentAction(
    ({ threadId, text }: { threadId: string; text: string }, key: string) =>
      createKnowledgeCommentReply(knowledgeId, threadId, { text }, { "Idempotency-Key": key }),
  );
  const sendResolved = useIdempotentAction(
    ({ threadId, resolved }: { threadId: string; resolved: boolean }, key: string) =>
      (resolved ? resolveKnowledgeComment : reopenKnowledgeComment)(knowledgeId, threadId, {
        "Idempotency-Key": key,
      }),
  );
  const refreshOnError = (error: unknown) => {
    void refresh();
    throw error;
  };

  return {
    refresh,
    create: async (body: KnowledgeCommentCreate) => add(await sendComment(body)),
    reply: async (threadId: string, text: string) =>
      add(await sendReply({ threadId, text }).catch(refreshOnError)),
    edit: async ({ id, version }: KnowledgeComment, text: string) =>
      replace(
        await updateKnowledgeComment(
          knowledgeId,
          id,
          { text },
          { "If-Match": ifMatch(version ?? 0) },
        ).catch(refreshOnError),
      ),
    setResolved: async (threadId: string, resolved: boolean) =>
      replace(await sendResolved({ threadId, resolved }).catch(refreshOnError)),
    remove: async ({ id }: KnowledgeComment) => {
      await deleteKnowledgeComment(knowledgeId, id).catch((error: unknown) => {
        if (!isNotFoundError(error)) refreshOnError(error);
      });
      change((items) => items.filter((item) => item.id !== id && item.parent_id !== id));
    },
  };
}

export type CommentActions = ReturnType<typeof useCommentActions>;
