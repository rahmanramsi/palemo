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
    <span className={cn("max-w-[40ch] min-w-0 break-words", className)}>
      <span className="text-muted-foreground">{t`Created by`}</span>{" "}
      <span className="text-foreground">{user.name}</span>
    </span>
  );
}
