// Route `/knowledge/$id` (journeys J-S6, J-V2) on the shared DetailPage: kind, author, "Open in
// editor" (route `edit`, Wordcraft) + More: download .docx, delete; facts; main = the reading view
// of the .docx (`reading.blocks`, plain React elements) or, for old items without a document, the
// Markdown body through LazySafeMarkdown (raw HTML dropped, URL allowlist, ±65ch); aside = sharing
// and "Linked to". Never loads Wordcraft. No tabs (UX §18.9). Edit/Delete follow `can_edit`
// (display hint; the API re-checks). 404/403/malformed id → "Knowledge not available".
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { DownloadIcon, PencilIcon, Trash2Icon, UsersIcon } from "lucide-react";
import { Suspense, useState } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import { problemMessage } from "@/api/problem-messages";
import { KnowledgeLinkedTargets } from "@/features/knowledge/components/knowledge-linked-targets";
import { KnowledgeReading } from "@/features/knowledge/components/knowledge-reading";
import { downloadKnowledgeDocument } from "@/features/knowledge/document";
import { useFormat } from "@/shared/lib/format";
import { KindBadge, UpdatedAt } from "@/features/knowledge/components/knowledge-cells";
import { knowledgeKindDescriptions } from "@/features/knowledge/labels";
import {
  forgetKnowledge,
  isKnowledgeId,
  knowledgeDetailRoute,
  useKnowledgeItem,
} from "@/features/knowledge/queries";
import { DetailPage, DetailSection } from "@/shared/detail/detail-page";
import { DetailFallback } from "@/shared/detail/detail-states";
import { canEdit, usePermissions } from "@/shared/lib/permissions";
import { LazySafeMarkdown } from "@/shared/lib/lazy-safe-markdown";
import { useMountAfterFirstOpen } from "@/shared/overlays/use-overlay-param";
import { recallListSearch } from "@/shared/lib/list-memory";
import { removeRecordTabs } from "@/app/workspace-tabs/store";

const DeleteKnowledgeDialog = lazyWithRetry(
  () => import("@/features/knowledge/components/delete-knowledge-dialog"),
);

function Shares({ item }: { item: KnowledgeDetail }) {
  const { t } = useLingui();
  return (
    <DetailSection id="knowledge-shares-heading" title={t`Shared with`} card>
      <ul className="flex flex-wrap gap-1.5">
        <li>
          <Badge variant="secondary" className="max-w-64">
            <span className="truncate">{t`Everyone in ${item.division_name}`}</span>
          </Badge>
        </li>
        {item.shares.map((s) => (
          <li key={`${s.type}:${s.id}`}>
            <Badge variant="outline" className="max-w-64">
              {s.type === "team" ? <UsersIcon aria-hidden="true" /> : null}
              <span className="truncate">
                {s.type === "team" ? t`Team ${s.name}` : t`Division ${s.name}`}
              </span>
            </Badge>
          </li>
        ))}
      </ul>
    </DetailSection>
  );
}

function KnowledgeArticle({ item }: { item: KnowledgeDetail }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [deleting, setDeleting] = useState(false);
  const mounted = useMountAfterFirstOpen(deleting);
  const editable = canEdit(item);
  const format = useFormat();
  const hasDocument = item.document !== null;
  // Rough skeleton height from the body length, so the page doesn't jump when the chunk lands.
  const lines = Math.min(24, Math.max(3, Math.ceil(item.body_markdown.length / 90)));
  const [downloading, setDownloading] = useState(false);
  const download = () => {
    if (downloading) return;
    setDownloading(true);
    downloadKnowledgeDocument(item)
      .catch((e: unknown) => toast.add({ type: "error", title: i18n._(problemMessage(e)) }))
      .finally(() => setDownloading(false));
  };
  const sizeKb = item.document ? Math.max(1, Math.round(item.document.size_bytes / 1024)) : 0;
  const sizeText = format.number(sizeKb);

  let body;
  if (item.reading) {
    body = (
      <>
        <KnowledgeReading blocks={item.reading.blocks} />
        {item.reading.truncated ? (
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            {t`Preview shortened`}
            <Button type="button" variant="link" className="h-auto p-0" onClick={download}>
              {t`Download .docx`}
            </Button>
          </p>
        ) : null}
      </>
    );
  } else if (hasDocument) {
    // Extraction failed or is pending: the file itself is still there.
    body = <p className="text-sm text-muted-foreground">{t`No preview for this document`}</p>;
  } else if (item.body_markdown.trim()) {
    body = <LazySafeMarkdown fallbackLines={lines}>{item.body_markdown}</LazySafeMarkdown>;
  } else {
    body = <p className="text-sm text-muted-foreground">{t`No text yet`}</p>;
  }

  const downloadAction = {
    id: "download",
    label: t`Download .docx`,
    icon: DownloadIcon,
    onSelect: download,
  };

  return (
    <DetailPage
      title={item.title}
      module={t`Knowledge`}
      recordId={item.id}
      crumbs={[
        {
          label: t`Knowledge`,
          link: { to: "/knowledge", search: recallListSearch("/knowledge", {}) },
        },
      ]}
      status={
        <span title={i18n._(knowledgeKindDescriptions[item.kind])}>
          <KindBadge kind={item.kind} />
        </span>
      }
      // The creator: "Created by" on every record kind (W-15, F-r7-011), label + value (W-1).
      meta={
        <span className="max-w-[40ch] min-w-0 [overflow-wrap:anywhere]">
          <span className="text-muted-foreground">{t`Created by`}</span>{" "}
          <span className="text-foreground">{item.author.name}</span>
        </span>
      }
      primaryAction={
        editable ? (
          <Link
            to="/knowledge/$id/edit"
            params={{ id: item.id }}
            className={buttonVariants({ className: "pointer-coarse:h-11" })}
          >
            <PencilIcon aria-hidden="true" data-icon="inline-start" />
            {t`Open in editor`}
          </Link>
        ) : hasDocument ? (
          <Button
            type="button"
            variant="outline"
            className="pointer-coarse:h-11"
            aria-disabled={downloading || undefined}
            onClick={download}
          >
            <DownloadIcon aria-hidden="true" data-icon="inline-start" />
            {t`Download .docx`}
          </Button>
        ) : null
      }
      overflowActions={
        editable
          ? [
              ...(hasDocument ? [downloadAction] : []),
              {
                id: "delete",
                label: t`Delete knowledge`,
                icon: Trash2Icon,
                destructive: true,
                onSelect: () => setDeleting(true),
              },
            ]
          : []
      }
      facts={[
        { label: t`Division`, value: item.division_name },
        { label: t`Updated`, value: <UpdatedAt value={item.updated_at} /> },
        {
          label: t`Version`,
          value: <span className="font-numeric tabular-nums">{item.display_version}</span>,
        },
        item.document
          ? {
              label: t`File`,
              value: <span className="font-numeric tabular-nums">{t`DOCX · ${sizeText} KB`}</span>,
            }
          : null,
      ]}
      main={<div className="grid max-w-[72ch] min-w-0 gap-3">{body}</div>}
      aside={
        <>
          <Shares item={item} />
          <KnowledgeLinkedTargets item={item} />
        </>
      }
    >
      {mounted ? (
        <Suspense fallback={null}>
          <DeleteKnowledgeDialog
            item={item}
            open={deleting}
            onOpenChange={setDeleting}
            onDeleted={() => {
              // Its tabs go with it (a tab of a deleted record would only show "not available").
              removeRecordTabs(item.id);
              void navigate({ to: "/knowledge" }).then(() => forgetKnowledge(queryClient, item.id));
            }}
          />
        </Suspense>
      ) : null}
    </DetailPage>
  );
}

export function KnowledgeDetailPage() {
  const { t } = useLingui();
  const { id } = knowledgeDetailRoute.useParams();
  const query = useKnowledgeItem(id);
  // Header actions to reserve while loading (D-25, F-r6-007): a /me hint, display only.
  const perms = usePermissions();
  if (query.data && isKnowledgeId(id)) return <KnowledgeArticle item={query.data} />;
  return (
    <DetailFallback
      actions={perms?.create_knowledge === true ? "row" : false}
      query={query}
      validId={isKnowledgeId(id)}
      objectName={t`Knowledge`}
      errorTitle={t`Knowledge couldn’t be loaded`}
      facts={3}
      unavailable={{
        title: t`Knowledge not available`,
        list: { label: t`Go to Knowledge`, link: { to: "/knowledge" } },
      }}
    />
  );
}
