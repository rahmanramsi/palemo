import { Plural } from "@lingui/react/macro";
import { MessageSquareIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";

export function OpenCommentsBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <Badge variant="outline" data-slot="open-comments-badge">
      <MessageSquareIcon aria-hidden="true" />
      <Plural value={count} one="# comment" other="# comments" />
    </Badge>
  );
}
