// The creator slot of a detail header's meta line (D-1, W-11, F-r7-004): `created_by_user` from
// the API. When the creator no longer resolves (null) the pair is left out ("Unknown" is not a
// value). The meta line wraps freely and the skeleton never reserves this pair, so its absence
// shifts nothing.
import { useLingui } from "@lingui/react/macro";

import type { UserSummary } from "@/api/generated/model/userSummary";
import { cn } from "@/shared/lib/utils";

export function DetailOwner({
  user,
  className,
}: {
  user: Pick<UserSummary, "name"> | null | undefined;
  className?: string;
}) {
  const { t } = useLingui();
  if (!user) return null;
  return (
    // Label + value, no colon (W-1, F-r4-064). Long names wrap at word boundaries; a single
    // unbroken name still breaks rather than overflow the header.
    <span className={cn("max-w-[40ch] min-w-0 break-words", className)}>
      <span className="text-muted-foreground">{t`Created by`}</span>{" "}
      <span className="text-foreground">{user.name}</span>
    </span>
  );
}
