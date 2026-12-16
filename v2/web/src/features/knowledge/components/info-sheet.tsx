import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { PencilIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { OpenCommentsBadge } from "@/features/knowledge/components/comment-list";
import { UpdatedAt } from "@/features/knowledge/components/knowledge-cells";
import { UsedInChips } from "@/features/knowledge/components/knowledge-linked-targets";
import { knowledgeKindDescriptions, knowledgeKindLabels } from "@/features/knowledge/labels";
import { useFormat } from "@/shared/lib/format";
import { PanelSheet } from "@/shared/overlays/panel-sheet";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 [overflow-wrap:anywhere]">{children}</dd>
    </>
  );
}

export function SharingStatus({ item }: { item: KnowledgeDetail }) {
  const { t } = useLingui();
  if (item.status === "draft") return <Badge variant="outline">{t`Draft · Only you`}</Badge>;
  const extra = item.shares.length;
  const division = item.division_name;
  return (
    <Badge
      variant="secondary"
      className="max-w-56"
      title={item.shares.map((s) => s.name).join(", ")}
    >
      <span className="truncate">
        {extra === 0 ? t`Division ${division}` : t`Division ${division} + ${extra}`}
      </span>
    </Badge>
  );
}

export default function InfoSheet({
  item,
  open,
  onClose,
  onEditDetails,
}: {
  item: KnowledgeDetail;
  open: boolean;
  onClose: () => void;
  onEditDetails?: (() => void) | undefined;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const format = useFormat();
  const by = item.updated_by.name;
  const timestamp = (at: string) => (
    <span className="font-numeric tabular-nums">{format.dateTime(at)}</span>
  );
  return (
    <PanelSheet open={open} onClose={onClose} title={t`Info`} description={item.title}>
      <div className="grid gap-4 pt-1" data-slot="knowledge-info">
        <dl className="grid grid-cols-[fit-content(40%)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
          <Row label={t`Kind`}>
            <span title={i18n._(knowledgeKindDescriptions[item.kind])}>
              {i18n._(knowledgeKindLabels[item.kind])}
            </span>
          </Row>
          <Row label={t`Status`}>
            {item.status === "draft" ? t`Draft` : t`Published`}
            {item.published_at ? (
              <span className="text-muted-foreground"> · {timestamp(item.published_at)}</span>
            ) : null}
          </Row>
          <Row label={t`Division`}>{item.division_name}</Row>
          <Row label={t`Shared with`}>
            <span className="grid justify-items-start gap-1">
              <SharingStatus item={item} />
              {item.status !== "draft" && item.shares.length > 0 ? (
                <span className="text-muted-foreground">
                  {item.shares.map((s) => s.name).join(", ")}
                </span>
              ) : null}
            </span>
          </Row>
          <Row label={t`Author`}>{item.author.name}</Row>
          <Row label={t`Created`}>{timestamp(item.created_at)}</Row>
          <Row label={t`Updated`}>
            <UpdatedAt value={item.updated_at} /> {t`by ${by}`}
          </Row>
          {item.document ? (
            <Row label={t`Version`}>
              <span className="font-numeric tabular-nums">{item.document.version_number}</span>
            </Row>
          ) : null}
          {item.open_comment_count > 0 ? (
            <Row label={t`Comments`}>
              <OpenCommentsBadge count={item.open_comment_count} />
            </Row>
          ) : null}
        </dl>
        {item.linked_targets.length > 0 ? <UsedInChips item={item} /> : null}
        {onEditDetails ? (
          <Button
            type="button"
            variant="outline"
            className="justify-self-start pointer-coarse:h-11"
            onClick={onEditDetails}
          >
            <PencilIcon aria-hidden="true" data-icon="inline-start" />
            {t`Edit details`}
          </Button>
        ) : null}
      </div>
    </PanelSheet>
  );
}
