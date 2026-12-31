import { Plural, Trans } from "@lingui/react/macro";
import { LockKeyholeIcon, MessageSquareIcon, UsersIcon } from "lucide-react";

import type { KnowledgeStatus } from "@/api/generated/model/knowledgeStatus";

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

export function KnowledgeAccessLabel({
  status,
  shares,
}: {
  status: KnowledgeStatus;
  shares: number;
}) {
  const draft = status === "draft";
  const Icon = draft ? LockKeyholeIcon : UsersIcon;
  const groups = shares + 1;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      <span className="truncate">
        {draft ? (
          <Trans>Only me</Trans>
        ) : shares > 0 ? (
          <Plural value={groups} one="# group" other="# groups" />
        ) : (
          <Trans>Division</Trans>
        )}
      </span>
    </span>
  );
}
