// Vision and missions in the division frame's header (F-r4-020), split from division-header.tsx.
// Missions are a numbered list (`Division.missions`, active, in order), never one joined text.
import { useLingui } from "@lingui/react/macro";
import { ChevronDownIcon } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";

import type { Division } from "@/api/generated/model/division";
import type { Mission } from "@/api/generated/model/mission";
import { Button } from "@/components/ui/button";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { cn } from "@/shared/lib/utils";

function Missions({
  missions,
  empty,
  clamp,
}: {
  missions: readonly Mission[];
  empty: string;
  clamp: boolean;
}) {
  const { t } = useLingui();
  return (
    <div className="grid min-w-0 content-start gap-1">
      <dt className="text-sm font-medium text-muted-foreground">{t`Missions`}</dt>
      {/* Same two-line height as the vision until "Show full text" (D-25). */}
      <dd
        className={cn(
          "max-w-[65ch] text-sm [overflow-wrap:anywhere]",
          clamp && "md:h-10 md:overflow-hidden",
        )}
      >
        {missions.length === 0 ? (
          <span className="text-muted-foreground">{empty}</span>
        ) : (
          <ol className="grid">
            {missions.map((m) => (
              <li key={m.id} className="grid grid-cols-[1.5rem_minmax(0,1fr)]">
                <span className="font-numeric text-muted-foreground tabular-nums">{m.number}</span>
                <span>{m.text}</span>
              </li>
            ))}
          </ol>
        )}
      </dd>
    </div>
  );
}

function Statement({
  label,
  value,
  empty,
  clamp,
}: {
  label: string;
  value: string | null;
  empty: string;
  clamp: boolean;
}) {
  return (
    <div className="grid min-w-0 content-start gap-1">
      <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
      {/* From md two lines (a fixed height the skeleton reserves, D-25) until "Show full text". */}
      <dd
        className={cn(
          "max-w-[65ch] text-sm [overflow-wrap:anywhere] whitespace-pre-line",
          clamp && "md:line-clamp-2 md:min-h-10",
        )}
      >
        {value ?? <span className="text-muted-foreground">{empty}</span>}
      </dd>
    </div>
  );
}

/**
 * Vision and missions. Phones: one toggle row (the page's own list starts above the fold). From md:
 * both side by side, two lines each, and a "Show full text" row whose space is always reserved
 * (invisible when nothing is cut), so the list below never moves.
 */
export function DivisionStatements({ division }: { division: Division }) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState(false);
  const [cut, setCut] = useState(false);
  const listRef = useRef<HTMLDListElement>(null);
  const panelId = useId();
  const name = division.name;
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || full) return;
    const measure = () =>
      setCut([...list.querySelectorAll("dd")].some((dd) => dd.scrollHeight > dd.clientHeight + 1));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, [full, division.vision, division.missions]);
  const chevron = (turned: boolean) => (
    <ChevronDownIcon
      aria-hidden="true"
      data-icon="inline-start"
      className={cn("transition-transform motion-reduce:transition-none", turned && "rotate-180")}
    />
  );
  return (
    <section aria-label={t`Vision and mission of ${name}`} className="grid gap-3">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="-ms-2 w-fit md:hidden pointer-coarse:h-11"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        {chevron(open)}
        {open ? t`Hide vision and mission` : t`Show vision and mission`}
      </Button>
      <dl
        ref={listRef}
        id={panelId}
        className={cn("gap-4 md:grid md:grid-cols-2", open ? "grid" : "hidden")}
      >
        <Statement
          label={t`Vision`}
          value={division.vision}
          empty={t`No vision yet`}
          clamp={!full}
        />
        <Missions missions={division.missions} empty={t`No missions yet`} clamp={!full} />
      </dl>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={cn(
          "-ms-2 hidden w-fit md:inline-flex pointer-coarse:h-11",
          !cut && !full && "invisible",
        )}
        aria-expanded={full}
        aria-controls={panelId}
        onClick={() => setFull((v) => !v)}
      >
        {chevron(full)}
        {full ? t`Hide full text` : t`Show full text`}
      </Button>
    </section>
  );
}

/** Same size as DivisionStatements: the toggle row below md; two-line statements + toggle from md. */
export function StatementsSkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-3">
      <SkeletonBlock className="h-7 w-48 rounded-lg max-md:pointer-coarse:h-11 md:h-16 md:w-full" />
      <div className="hidden h-7 pointer-coarse:h-11 md:block" />
    </div>
  );
}
