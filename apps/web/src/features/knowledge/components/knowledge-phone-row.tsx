import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { FileTextIcon } from "lucide-react";

import type { KnowledgeItem } from "@/api/generated/model/knowledgeItem";
import { OpenCommentsMark } from "@/features/knowledge/components/knowledge-cells";
import { UpdatedDate } from "@/features/knowledge/components/updated-date";
import { knowledgeKindLabels } from "@/features/knowledge/labels";
import { ListRowLines, RowIcon } from "@/shared/list-reader/list-row";

export function KnowledgePhoneRow({
  item,
  shared,
  onPrefetch,
}: {
  item: KnowledgeItem;
  shared: boolean;
  onPrefetch: (id: string) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  return (
    <li>
      <Link
        to="/knowledge/$id"
        params={{ id: item.id }}
        onPointerDown={() => onPrefetch(item.id)}
        className="flex min-h-16.5 min-w-0 items-center gap-[0.6875rem] px-4 py-2.5 focus-visible:-outline-offset-2 active:bg-muted"
      >
        <ListRowLines
          lead={<RowIcon icon={FileTextIcon} />}
          title={<span dir="auto">{item.title}</span>}
          time={<UpdatedDate at={item.updated_at} />}
          tag={item.status === "draft" ? t`Draft` : undefined}
          snippet={
            <>
              {i18n._(knowledgeKindLabels[item.kind])} ·{" "}
              <bdi>{shared ? item.division_name : item.updated_by.name}</bdi>
            </>
          }
          state={
            item.open_comment_count > 0 ? (
              <OpenCommentsMark count={item.open_comment_count} />
            ) : undefined
          }
        />
      </Link>
    </li>
  );
}
