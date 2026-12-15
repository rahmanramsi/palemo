import { useLingui } from "@lingui/react";
import { Plural, Trans } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";

import type { KnowledgeItem } from "@/api/generated/model/knowledgeItem";
import type { KnowledgeKind } from "@/api/generated/model/knowledgeKind";
import { Badge } from "@/components/ui/badge";
import { knowledgeKindLabels } from "@/features/knowledge/labels";
import { RelativeTime } from "@/shared/display/relative-time";
import { preloadSafeMarkdown } from "@/shared/lib/lazy-safe-markdown";
import { cn } from "@/shared/lib/utils";

export function KindBadge({ kind }: { kind: KnowledgeKind }) {
  const { i18n } = useLingui();
  return <Badge variant="secondary">{i18n._(knowledgeKindLabels[kind])}</Badge>;
}

export function UpdatedAt({ value, className }: { value: string; className?: string }) {
  return <RelativeTime timestamp={value} {...(className ? { className } : {})} />;
}

export function DraftBadge() {
  return (
    <Badge variant="outline">
      <Trans>Draft</Trans>
    </Badge>
  );
}

export function KnowledgeLink({
  item,
  stretched = false,
}: {
  item: Pick<KnowledgeItem, "id" | "title">;
  stretched?: boolean;
}) {
  return (
    <Link
      to="/knowledge/$id"
      params={{ id: item.id }}
      onPointerEnter={preloadSafeMarkdown}
      onFocus={preloadSafeMarkdown}
      title={item.title}
      className={cn(
        "line-clamp-2 font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline",
        stretched && "outline-none after:absolute after:inset-0 after:rounded-xl",
      )}
    >
      {item.title}
    </Link>
  );
}

export function SharedCount({ count }: { count: number }) {
  if (count === 0) {
    return (
      <span className="whitespace-nowrap">
        <Trans>Division only</Trans>
      </span>
    );
  }
  return (
    <span className="whitespace-nowrap">
      <Plural value={count} one="Division + # more" other="Division + # more" />
    </span>
  );
}
