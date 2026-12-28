import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Suspense, useEffect, useRef, type ReactNode } from "react";

import { isForbiddenError, isNotFoundError } from "@/api/client";
import { Forbidden } from "@/app/access-pages";
import { buttonVariants } from "@/components/ui/button";
import { KnowledgeNotFound } from "@/features/knowledge/components/knowledge-not-found";
import { prefetchCurrentContent } from "@/features/knowledge/canvas/page/document-content";
import { hasDocument } from "@/features/knowledge/document";
import { MD_QUERY, useMediaQuery } from "@/shared/overlays/use-media-query";
import { DocumentPageSkeleton } from "@/features/knowledge/components/document-skeleton";
import {
  isKnowledgeId,
  knowledgeDocumentRoute,
  useKnowledgeItem,
} from "@/features/knowledge/queries";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { lazyWithRetry } from "@/shared/lib/lazy";

const CanvasDocumentScreen = lazyWithRetry(
  () => import("@/features/knowledge/canvas/page/canvas-document-screen"),
);

function FullScreenState({ children }: { children: ReactNode }) {
  const { t } = useLingui();
  return (
    <div
      data-slot="knowledge-editor-frame"
      className="fixed inset-0 flex h-dvh flex-col overflow-y-auto bg-background"
    >
      <div className="flex h-14 shrink-0 items-center border-b px-3">
        <Link to="/knowledge" className={buttonVariants({ variant: "ghost" })}>
          {t`Back to Knowledge`}
        </Link>
      </div>
      <div className="mx-auto w-full max-w-3xl p-4">{children}</div>
    </div>
  );
}

function DocumentScreenSkeleton() {
  return (
    <div
      data-slot="knowledge-editor-frame"
      className="fixed inset-0 flex h-dvh flex-col bg-background"
    >
      <div
        aria-hidden="true"
        className="flex h-14 shrink-0 items-center gap-1 border-b px-2 sm:gap-2 sm:px-3"
      >
        <SkeletonBlock className="size-9 shrink-0 rounded-md pointer-coarse:size-11" />
        <SkeletonBlock className="h-6 w-64 max-w-[50%] rounded-md" />
      </div>
      <div className="relative min-h-0 flex-1">
        <DocumentPageSkeleton />
      </div>
      <LoadingStatus />
    </div>
  );
}

export function KnowledgeDocumentPage() {
  const { t } = useLingui();
  const { id } = knowledgeDocumentRoute.useParams();
  const query = useKnowledgeItem(id);

  const queryClient = useQueryClient();
  const loaded = query.data;
  const { version, view } = knowledgeDocumentRoute.useSearch();
  const wide = useMediaQuery(MD_QUERY);
  const opensPages = wide || view === "pages";
  const prefetched = useRef(false);

  useEffect(() => {
    if (!loaded || !opensPages || prefetched.current) return;
    prefetched.current = true;
    if (version === undefined && hasDocument(loaded)) prefetchCurrentContent(queryClient, loaded);
    void import("@/features/knowledge/canvas/editor-library")
      .then(({ loadCanvasEditor }) => loadCanvasEditor())
      .catch(() => undefined);
  }, [opensPages, loaded, version, queryClient]);

  if (!isKnowledgeId(id) || isNotFoundError(query.error)) {
    return (
      <FullScreenState>
        <KnowledgeNotFound />
      </FullScreenState>
    );
  }
  if (isForbiddenError(query.error)) {
    return (
      <FullScreenState>
        <Forbidden embedded requestId={query.error.requestId} />
      </FullScreenState>
    );
  }
  if (query.data) {
    return (
      <Suspense fallback={<DocumentScreenSkeleton />}>
        <CanvasDocumentScreen key={id} item={query.data} />
      </Suspense>
    );
  }
  if (query.error) {
    return (
      <FullScreenState>
        <ErrorState
          title={t`Knowledge couldn’t be loaded`}
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      </FullScreenState>
    );
  }
  return <DocumentScreenSkeleton />;
}
