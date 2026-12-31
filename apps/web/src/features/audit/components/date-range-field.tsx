import { useLingui } from "@lingui/react/macro";
import { CalendarIcon } from "lucide-react";
import { Suspense, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import type { DateRangeValue } from "@/features/audit/components/date-range-calendar";
import { useFormat } from "@/shared/lib/format";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { cn } from "@/shared/lib/utils";
import { useMountAfterFirstOpen } from "@/shared/overlays/use-overlay-param";

const DateRangePopup = lazyWithRetry(
  () => import("@/features/audit/components/date-range-calendar"),
);

export function DateRangeField({
  id,
  value,
  onChange,
  invalid,
  describedBy,
  title,
  emptyText,
}: {
  id: string;
  value: DateRangeValue;
  onChange: (next: DateRangeValue) => void;
  invalid: boolean;
  describedBy: string | undefined;
  title: string;
  emptyText?: string;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const [open, setOpen] = useState(false);
  const mounted = useMountAfterFirstOpen(open);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const text =
    value.from || value.to
      ? value.from === value.to || !value.to || !value.from
        ? format.date(value.from || value.to)
        : format.dateRange(value.from, value.to)
      : null;
  const shown = text ?? emptyText ?? t`Any time`;
  return (
    <>
      <Button
        ref={triggerRef}
        id={id}
        type="button"
        variant="outline"
        aria-haspopup="dialog"
        aria-label={`${title}: ${text ?? t`Any time`}`}
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onClick={() => setOpen((v) => !v)}
        className="w-full justify-start bg-transparent font-normal pointer-coarse:h-11 dark:bg-input/30"
      >
        <CalendarIcon aria-hidden="true" data-icon="inline-start" />
        <span className={cn("truncate", !text && "text-muted-foreground")}>{shown}</span>
      </Button>
      {mounted ? (
        <Suspense fallback={null}>
          <DateRangePopup
            open={open}
            onOpenChange={setOpen}
            title={title}
            value={value}
            anchorRef={triggerRef}
            onChange={(next, done) => {
              if (!done) return;
              onChange(next);
              setOpen(false);
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}
