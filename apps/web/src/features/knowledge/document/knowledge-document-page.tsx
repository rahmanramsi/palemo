import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { Suspense, useEffect } from "react";

import { isForbiddenError, isNotFoundError } from "@/api/client";
import { KnowledgeNotFound } from "@/features/knowledge/components/knowledge-not-found";
import { prefetchContent } from "@/features/knowledge/document/document-content";
import { DocumentSkeleton } from "@/features/knowledge/document/document-skeleton";
import { DocumentScreen, loadDocumentScreen } from "@/features/knowledge/document/prefetch";
import {
  isKnowledgeId,
  knowledgeDocumentRoute,
  useKnowledgeItem,
} from "@/features/knowledge/queries";
import { ErrorState } from "@/shared/async/error-state";
import { PageFrame } from "@/shared/components/page-frame";
import { useOriginCrumbs } from "@/shared/detail/origin-crumbs";
import { recallListSearch } from "@/shared/lib/list-memory";

export function KnowledgeDocumentPage() {
  const { t } = useLingui();
  const { id } = knowledgeDocumentRoute.useParams();
  const { version } = knowledgeDocumentRoute.useSearch();
  const queryClient = useQueryClient();
  const query = useKnowledgeItem(id);
  const crumbs = useOriginCrumbs([
    {
      label: t`Knowledge`,
      link: { to: "/knowledge", search: recallListSearch("/knowledge", {}) },
    },
  ]);

  const valid = isKnowledgeId(id);
  useEffect(() => {
    if (!valid) return;
    void loadDocumentScreen();
    if (version === undefined) prefetchContent(queryClient, id);
  }, [valid, version, queryClient, id]);

  const gone = isNotFoundError(query.error) || isForbiddenError(query.error);
  if (query.data) {
    return (
      <Suspense fallback={<DocumentSkeleton crumbs={crumbs} />}>
        <DocumentScreen
          key={id}
          item={query.data}
          versionId={version}
          gone={gone}
          crumbs={crumbs}
        />
      </Suspense>
    );
  }
  if (valid && !query.error) return <DocumentSkeleton crumbs={crumbs} />;
  return (
    <PageFrame title={t`Knowledge`} heading="hidden" crumbs={crumbs}>
      {!valid || gone ? (
        <KnowledgeNotFound />
      ) : (
        <ErrorState
          title={t`Knowledge couldn’t be loaded`}
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      )}
    </PageFrame>
  );
}
