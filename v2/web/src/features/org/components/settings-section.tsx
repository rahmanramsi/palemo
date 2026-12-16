import { useLingui } from "@lingui/react/macro";
import { PencilIcon } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { LoadingStatus, SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";
import { SettingsCard } from "@/shared/components/settings-frame";
import { cn } from "@/shared/lib/utils";

const FIRST_FIELD =
  'input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), [role="combobox"], [role="radio"][tabindex="0"], button[role="radio"]:not([disabled])';

export function SettingsSection({
  id,
  heading,
  editing,
  onEdit,
  summary,
  pending = false,
  children,
}: {
  id: string;
  heading: string;
  editing: boolean;
  onEdit: (() => void) | undefined;
  summary: ReactNode;
  pending?: boolean;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const wasEditing = useRef(editing);
  useEffect(() => {
    if (wasEditing.current === editing) return;
    wasEditing.current = editing;
    const frame = requestAnimationFrame(() => {
      if (editing) {
        const field = bodyRef.current?.querySelector<HTMLElement>(FIRST_FIELD);
        (field ?? headingRef.current)?.focus();
      } else {
        (editButtonRef.current ?? headingRef.current)?.focus();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [editing]);
  return (
    <SettingsCard
      id={id}
      heading={heading}
      headingRef={headingRef}
      action={
        !editing && onEdit ? (
          <Button
            ref={editButtonRef}
            type="button"
            variant="outline"
            size="sm"
            className="pointer-coarse:h-11"
            aria-label={t`Edit ${heading}`}
            onClick={onEdit}
          >
            <PencilIcon aria-hidden="true" data-icon="inline-start" />
            {t`Edit`}
          </Button>
        ) : pending ? (
          <SkeletonBlock className="h-8 w-[4.5rem] rounded-md pointer-coarse:h-11" />
        ) : null
      }
    >
      <div ref={bodyRef} className="contents">
        {editing ? children : summary}
      </div>
    </SettingsCard>
  );
}

export function SettingsSummary({ children }: { children: ReactNode }) {
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[14rem_minmax(0,1fr)]">{children}</dl>
  );
}

export function SettingsSummarySkeleton({
  valueLines = 1,
  valueClassName,
}: {
  valueLines?: number;
  valueClassName?: string;
}) {
  return (
    <div className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[14rem_minmax(0,1fr)]">
      <SkeletonText width="9rem" />
      <div className={cn("grid", valueClassName)}>
        {Array.from({ length: valueLines }, (_, i) => (
          <SkeletonText key={i} width={i === 0 ? "14rem" : "8rem"} />
        ))}
      </div>
      <LoadingStatus />
    </div>
  );
}
