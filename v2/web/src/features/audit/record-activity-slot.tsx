// The detail pages' "Activity" section (UX §18, D-13, D-14): the record's history for everyone who
// can read the record (GET …/{id}/activity; the API answers 404 otherwise). The section's chunk and
// first page load when its place scrolls near the viewport (400 px ahead), so the header and key
// facts never wait for it. Until the first page arrives the place is empty (no height): a record
// without activity shows no section at all, and one with activity inserts it below what the reader
// is looking at instead of a placeholder collapsing in view (BB-2).
import { Suspense, useEffect, useRef, useState } from "react";

import type { ActivityRecordType } from "@/features/audit/components/record-activity";
import { lazyWithRetry } from "@/shared/lib/lazy";

const RecordActivity = lazyWithRetry(() => import("@/features/audit/components/record-activity"));

export function RecordActivitySlot({
  type,
  id,
  version,
  eager = false,
  onFirstPage,
}: {
  type: ActivityRecordType;
  id: string;
  /**
   * The record's `version` (an objective's `activity_version`, which also follows its KPIs): a
   * change of the record (by anyone) reloads its activity.
   */
  version: number;
  /** Load at once instead of when the place scrolls near (e.g. before scrolling to a section below). */
  eager?: boolean;
  /** Called once the first page has arrived (or failed): the section's height is final. */
  onFirstPage?: (() => void) | undefined;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(eager);
  if (eager && !visible) setVisible(true);
  useEffect(() => {
    const el = ref.current;
    if (visible || !el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setVisible(true);
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);
  return (
    <div ref={ref} className="min-w-0">
      {visible ? (
        <Suspense fallback={null}>
          <RecordActivity
            key={`${type}:${id}`}
            type={type}
            id={id}
            version={version}
            onFirstPage={onFirstPage}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
