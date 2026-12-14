import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { CalendarCheckIcon, PartyPopperIcon, PlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import type { DueFilter } from "@/features/my-work/queries";
import { EmptyState } from "@/shared/async/empty-state";

/**
 * Empty state per due filter (UX §7.1) with one next step: another filter, or "Create task" when
 * no open task is left at all (W-24, F-r7-032; outline, the header keeps the filled primary).
 */
export function MyWorkEmpty({ due, onCreate }: { due: DueFilter; onCreate: () => void }) {
  const { t } = useLingui();
  const weekLink = (
    <Link
      to="/my-work"
      search={{ due: "week" }}
      replace
      className={buttonVariants({ variant: "outline" })}
    >
      {t`View this week`}
    </Link>
  );
  const allLink = (
    <Link
      to="/my-work"
      search={{ due: "all" }}
      replace
      className={buttonVariants({ variant: "outline" })}
    >
      {t`View all open tasks`}
    </Link>
  );
  const createButton = (
    <Button type="button" variant="outline" onClick={onCreate} className="pointer-coarse:h-11">
      <PlusIcon aria-hidden="true" data-icon="inline-start" />
      {t`Create task`}
    </Button>
  );
  // One action per empty state (W-24).
  const content: Record<DueFilter, { title: string; next: ReactNode }> = {
    today: { title: t`No open tasks due today`, next: weekLink },
    overdue: { title: t`No overdue tasks`, next: allLink },
    week: { title: t`No open tasks due this week`, next: allLink },
    all: { title: t`No open tasks`, next: createButton },
  };
  const c = content[due];
  return (
    <EmptyState
      icon={
        due === "all" ? (
          <PartyPopperIcon aria-hidden="true" className="size-5" />
        ) : (
          <CalendarCheckIcon aria-hidden="true" className="size-5" />
        )
      }
      title={c.title}
      action={c.next}
    />
  );
}
