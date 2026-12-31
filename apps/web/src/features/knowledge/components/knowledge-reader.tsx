import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { ArrowUpRightIcon, DownloadIcon, PencilIcon } from "lucide-react";
import { Suspense, type ReactNode } from "react";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { KnowledgeItem } from "@/api/generated/model/knowledgeItem";
import { usePinDetailAction } from "@/app/shell/pins-section/pin-menu";
import { Button, buttonVariants } from "@/components/ui/button";
import { SharingStatus } from "@/features/knowledge/components/info-sheet";
import { KindBadge } from "@/features/knowledge/components/knowledge-cells";
import { KnowledgeReading } from "@/features/knowledge/components/knowledge-reading";
import { OpenCommentsBadge } from "@/features/knowledge/components/open-comments-badge";
import { downloadKnowledgeDocument, hasDocument } from "@/features/knowledge/document";
import { useKnowledgeItem } from "@/features/knowledge/queries";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { LoadingStatus, SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";
import { DetailOverflowMenu } from "@/shared/detail/detail-actions";
import { isUnavailableError } from "@/shared/detail/detail-nav";
import { PersonTime } from "@/shared/display/person-time";
import { lazyWithRetry } from "@/shared/lib/lazy";
import {
  ReaderBody,
  ReaderError,
  ReaderHeader,
  ReaderPending,
  ReaderTitle,
} from "@/shared/list-reader/reader-parts";

const skeletonWidths = ["100%", "94%", "97%", "58%", "100%", "72%"];

const LeaveUnavailable = lazyWithRetry(() => import("@/app/shell/spaces/leave-unavailable"));

function ReaderActions({
  id,
  divisionId,
  canEdit,
}: {
  id: string;
  divisionId: string;
  canEdit: boolean;
}) {
  const { t } = useLingui();
  const pin = usePinDetailAction({ itemType: "knowledge", itemId: id, divisionId });
  return (
    <div className="flex items-center gap-2">
      <Link
        to="/knowledge/$id"
        params={{ id }}
        search={{}}
        className={buttonVariants({ variant: "outline" })}
      >
        <ArrowUpRightIcon aria-hidden="true" data-icon="inline-start" />
        {t`Open`}
      </Link>
      {canEdit ? (
        <Link
          to="/knowledge/$id"
          params={{ id }}
          search={{ mode: "edit" }}
          className={buttonVariants({ variant: "outline" })}
        >
          <PencilIcon aria-hidden="true" data-icon="inline-start" />
          {t`Edit`}
        </Link>
      ) : null}
      <DetailOverflowMenu actions={pin ? [pin] : []} variant="ghost" />
    </div>
  );
}

function ReaderHeading({
  item,
  sharing,
  updated,
}: {
  item: KnowledgeItem | KnowledgeDetail;
  sharing: ReactNode;
  updated: ReactNode;
}) {
  const { t } = useLingui();
  return (
    <div className="grid gap-2.5 pb-5">
      <ReaderTitle dir="auto">{item.title}</ReaderTitle>
      <div className="flex min-h-5.5 flex-wrap items-center gap-1.5">
        <KindBadge kind={item.kind} />
        <OpenCommentsBadge count={item.open_comment_count} />
        {sharing}
      </div>
      <div className="flex min-h-6 min-w-0 items-center gap-2 text-sm text-muted-foreground">
        {t`Updated`}
        {updated}
      </div>
    </div>
  );
}

function ReadingBody({ item, onReload }: { item: KnowledgeDetail; onReload: () => unknown }) {
  const { t } = useLingui();
  const showError = useActionErrorToast();
  const { reading } = item;
  if (!reading)
    return (
      <p className="text-sm text-muted-foreground">
        {hasDocument(item) ? t`Preview unavailable` : t`No text yet`}
      </p>
    );
  return (
    <>
      {reading.blocks.length > 0 || !reading.truncated ? (
        <KnowledgeReading blocks={reading.blocks} compact />
      ) : null}
      {reading.truncated ? (
        <div className="mt-6 flex flex-wrap items-center gap-3 border-t pt-4 text-sm text-muted-foreground">
          {t`Preview shortened`}
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              void downloadKnowledgeDocument(item).catch((e: unknown) => showError(e, onReload))
            }
          >
            <DownloadIcon aria-hidden="true" data-icon="inline-start" />
            {t`Download DOCX`}
          </Button>
        </div>
      ) : null}
    </>
  );
}

export function KnowledgeReader({ id, listed }: { id: string; listed: KnowledgeItem | undefined }) {
  const { t } = useLingui();
  const { data: item, error, refetch } = useKnowledgeItem(id);

  if (item)
    return (
      <>
        <ReaderHeader>
          <ReaderActions id={id} divisionId={item.division_id} canEdit={item.can_edit} />
        </ReaderHeader>
        <ReaderBody>
          <ReaderHeading
            item={item}
            sharing={<SharingStatus item={item} />}
            updated={<PersonTime avatar name={item.updated_by.name} at={item.updated_at} />}
          />
          <ReadingBody item={item} onReload={refetch} />
        </ReaderBody>
      </>
    );
  if (error)
    return (
      <>
        <ReaderError
          error={error}
          errorTitle={t`Knowledge couldn’t be loaded`}
          unavailableTitle={t`Knowledge not available`}
          onRetry={() => void refetch()}
        />
        {isUnavailableError(error) ? (
          <Suspense fallback={null}>
            <LeaveUnavailable />
          </Suspense>
        ) : null}
      </>
    );
  if (!listed) return <ReaderPending />;
  return (
    <>
      <ReaderHeader>
        <ReaderActions id={id} divisionId={listed.division_id} canEdit={false} />
      </ReaderHeader>
      <ReaderBody>
        <ReaderHeading
          item={listed}
          sharing={null}
          updated={
            <span className="inline-flex items-center gap-1.5">
              <SkeletonBlock className="size-6 rounded-full" />
              <PersonTime at={listed.updated_at} />
            </span>
          }
        />
        <div className="grid gap-2 text-base leading-relaxed">
          {skeletonWidths.map((width, i) => (
            <SkeletonText key={i} width={width} />
          ))}
        </div>
        <LoadingStatus />
      </ReaderBody>
    </>
  );
}
