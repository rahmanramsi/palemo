import { useLingui } from "@lingui/react/macro";
import type { ReactNode, Ref } from "react";

import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import { DueRow, OtherRow, type RowOpening } from "@/features/my-kpis/components/entry-rows";
import { groupHeadingClass, SheetHead, SheetPending } from "@/features/my-kpis/components/row-grid";
import type { EntrySheet } from "@/features/my-kpis/use-entry-sheet";
import { LoadMoreMark, type TaskPaging } from "@/features/tasks/board/load-more-mark";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus } from "@/shared/async/skeletons";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

function Group({
  id,
  title,
  count,
  headingRef,
  paging,
  children,
}: {
  id: string;
  title: string;
  count: number;
  headingRef?: Ref<HTMLHeadingElement>;
  paging: TaskPaging;
  children: ReactNode;
}) {
  const format = useFormat();
  return (
    <section aria-labelledby={id}>
      <h2 id={id} ref={headingRef} tabIndex={-1} className={cn("font-sans", groupHeadingClass)}>
        {title}
        {count > 0 ? (
          <span className="font-normal text-muted-foreground">
            {format.number(count)}
            {paging.hasNextPage ? "+" : null}
          </span>
        ) : null}
      </h2>
      {count > 0 ? <ul className="divide-y border-y">{children}</ul> : null}
      <LoadMoreMark paging={paging} count={count} skeletonClassName="mt-1 h-16 rounded-lg" />
    </section>
  );
}

export function EntryList({
  sheet,
  others,
  duePaging,
  otherPaging,
  opening,
  year,
  loading,
  busy,
  error,
  onRetry,
  showsDue,
  headingRef,
}: {
  sheet: EntrySheet;
  others: readonly KpiWithObjective[];
  duePaging: TaskPaging;
  otherPaging: TaskPaging;
  opening: RowOpening;
  year: number;
  loading: boolean;
  busy: boolean;
  error: unknown;
  onRetry: () => void;
  showsDue: boolean;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const { t } = useLingui();
  if (error)
    return (
      <ErrorState
        error={error}
        title={t`KPIs couldn’t be loaded`}
        onRetry={onRetry}
        className="mt-3 max-md:mx-4"
      />
    );
  if (loading)
    return (
      <>
        <SheetHead />
        <SheetPending />
        <LoadingStatus />
      </>
    );
  const dueCount = sheet.rows.length;
  if (dueCount === 0 && others.length === 0)
    return (
      <div className="mt-3 max-md:mx-4">
        <EmptyState title={t`No KPIs in ${year}`} />
      </div>
    );
  return (
    <div aria-busy={busy || undefined} className={cn(busy && "opacity-60")}>
      <SheetHead />
      {showsDue ? (
        <Group
          id="kpis-to-fill"
          title={dueCount > 0 ? t`To fill in` : t`All actuals are filled in`}
          count={dueCount}
          headingRef={headingRef}
          paging={duePaging}
        >
          {sheet.rows.map((row) => (
            <DueRow key={row.target.key} row={row} sheet={sheet} opening={opening} />
          ))}
        </Group>
      ) : null}
      {others.length > 0 ? (
        <Group id="other-kpis" title={t`Other KPIs`} count={others.length} paging={otherPaging}>
          {others.map((item) => (
            <OtherRow key={item.kpi.id} item={item} sheet={sheet} opening={opening} />
          ))}
        </Group>
      ) : null}
    </div>
  );
}
