import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { PencilIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { Button } from "@/components/ui/button";
import { knowledgeKindDescriptions, knowledgeKindLabels } from "@/features/knowledge/labels";
import { PersonTime } from "@/shared/display/person-time";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 [overflow-wrap:anywhere]">{children}</dd>
    </>
  );
}

export function InfoPanel({
  item,
  onEditDetails,
  onOpenComments,
}: {
  item: KnowledgeDetail;
  onEditDetails: (() => void) | undefined;
  onOpenComments: () => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const divisionLabel = (division: string) => t`Division ${division}`;
  const visibleTo =
    item.status === "draft"
      ? t`Only you`
      : [
          divisionLabel(item.division_name),
          ...item.shares.map(({ type, name }) =>
            type === "division" ? divisionLabel(name) : name,
          ),
        ].join(", ");
  return (
    <div className="grid gap-4 pt-1" data-slot="knowledge-info">
      <dl className="grid grid-cols-[fit-content(40%)_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm">
        <Row label={t`Kind`}>
          {i18n._(knowledgeKindLabels[item.kind])}
          {item.kind === "note" ? null : (
            <span className="text-muted-foreground">
              {" · "}
              {i18n._(knowledgeKindDescriptions[item.kind])}
            </span>
          )}
        </Row>
        <Row label={t`Status`}>
          {item.status === "draft" ? t`Draft` : t`Published`}
          {item.published_at ? (
            <span className="text-muted-foreground">
              {" · "}
              <PersonTime at={item.published_at} />
            </span>
          ) : null}
        </Row>
        <Row label={t`Division`}>{item.division_name}</Row>
        <Row label={t`Visible to`}>{visibleTo}</Row>
        <Row label={t`Created by`}>{item.author.name}</Row>
        <Row label={t`Created`}>
          <PersonTime at={item.created_at} />
        </Row>
        <Row label={t`Updated`}>
          <PersonTime className="flex-wrap" name={item.updated_by.name} at={item.updated_at} />
        </Row>
        {item.document ? (
          <Row label={t`Version`}>
            <span className="tabular-nums">{item.document.version_number}</span>
          </Row>
        ) : null}
        {item.open_comment_count > 0 ? (
          <Row label={t`Open comments`}>
            <button
              type="button"
              className="tabular-nums underline underline-offset-4 pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:text-start"
              onClick={onOpenComments}
            >
              {item.open_comment_count}
            </button>
          </Row>
        ) : null}
      </dl>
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
  );
}
