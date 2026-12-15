import { useLingui } from "@lingui/react/macro";
import { useInfiniteQuery } from "@tanstack/react-query";

import {
  getListKnowledgeCommentsQueryKey,
  listKnowledgeComments,
} from "@/api/generated/endpoints/knowledge/knowledge";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { CommentList } from "@/features/knowledge/components/comment-list";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus } from "@/shared/async/skeletons";
import { flattenPages, LoadMoreButton, nextCursorParam } from "@/shared/data-table/load-more";
import { PanelSheet } from "@/shared/overlays/panel-sheet";

const COMMENT_PAGE_SIZE = 20;

function useKnowledgeComments(item: KnowledgeDetail, enabled: boolean) {
  const params = { limit: COMMENT_PAGE_SIZE };
  return useInfiniteQuery({
    queryKey: [...getListKnowledgeCommentsQueryKey(item.id, params), item.version, "infinite"],
    queryFn: ({ pageParam, signal }) =>
      listKnowledgeComments(
        item.id,
        { ...params, ...(pageParam ? { cursor: pageParam } : {}) },
        { signal },
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
    enabled,
  });
}

export default function CommentsSheet({
  item,
  open,
  onClose,
}: {
  item: KnowledgeDetail;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const query = useKnowledgeComments(item, open);
  const comments = flattenPages(query.data);
  let body;
  if (query.error) {
    body = (
      <ErrorState
        title={t`Comments couldn’t be loaded`}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  } else if (!query.data) {
    body = <LoadingStatus />;
  } else if (comments.length === 0) {
    body = <p className="text-sm text-muted-foreground">{t`No comments`}</p>;
  } else {
    const topLevel = comments.filter((c) => c.parent_id === null);
    const replies = new Map<string, number>();
    for (const c of comments) {
      if (c.parent_id !== null) replies.set(c.parent_id, (replies.get(c.parent_id) ?? 0) + 1);
    }
    body = (
      <CommentList
        comments={topLevel.map((c) => ({
          key: c.id,
          author: c.author,
          date: c.created_at,
          text: c.text,
          resolved: c.resolved,
          anchor: c.anchor_text,
          replies: replies.get(c.id) ?? 0,
        }))}
        footer={
          <LoadMoreButton
            hasNextPage={query.hasNextPage}
            isFetchingNextPage={query.isFetchingNextPage}
            fetchNextPage={query.fetchNextPage}
          >
            {t`Load more comments`}
          </LoadMoreButton>
        }
      />
    );
  }
  return (
    <PanelSheet open={open} onClose={onClose} title={t`Comments`} description={item.title}>
      {body}
    </PanelSheet>
  );
}
