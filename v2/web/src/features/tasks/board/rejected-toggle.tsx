import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { EyeIcon, EyeOffIcon } from "lucide-react";

import { cn } from "@/shared/lib/utils";

export function RejectedToggle({ shown }: { shown: boolean }) {
  const { t } = useLingui();
  return (
    <Link
      to="."
      search={(prev: Record<string, unknown>) => ({
        ...prev,
        rejected: shown ? undefined : ("show" as const),
      })}
      resetScroll={false}
      replace
      aria-pressed={shown}
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-medium pointer-coarse:h-11",
        shown ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:text-foreground",
      )}
      data-board-rejected=""
    >
      {shown ? (
        <EyeOffIcon aria-hidden="true" className="size-4" />
      ) : (
        <EyeIcon aria-hidden="true" className="size-4" />
      )}
      {t`Rejected`}
    </Link>
  );
}
