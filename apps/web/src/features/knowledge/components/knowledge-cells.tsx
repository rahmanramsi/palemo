import { useLingui } from "@lingui/react";
import { Plural, Trans } from "@lingui/react/macro";
import { MessageSquareIcon, Share2Icon } from "lucide-react";

import type { KnowledgeKind } from "@/api/generated/model/knowledgeKind";
import { Badge } from "@/components/ui/badge";
import { knowledgeKindLabels } from "@/features/knowledge/labels";
import { RelativeTime } from "@/shared/display/relative-time";

export function KindBadge({ kind }: { kind: KnowledgeKind }) {
  const { i18n } = useLingui();
  return <Badge variant="secondary">{i18n._(knowledgeKindLabels[kind])}</Badge>;
}

export function UpdatedAt({ value, className }: { value: string; className?: string }) {
  return <RelativeTime timestamp={value} {...(className ? { className } : {})} />;
}

export function SharedCountMark({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="whitespace-nowrap">
      <Share2Icon aria-hidden="true" className="me-1 inline size-3.5 align-[-0.1875em]" />
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">
        <Plural value={count} one="Division + # more" other="Division + # more" />
      </span>
    </span>
  );
}

export function OpenCommentsMark({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="whitespace-nowrap">
      <MessageSquareIcon aria-hidden="true" className="me-1 inline size-3.5 align-[-0.1875em]" />
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">
        <Plural value={count} one="# comment" other="# comments" />
      </span>
    </span>
  );
}
