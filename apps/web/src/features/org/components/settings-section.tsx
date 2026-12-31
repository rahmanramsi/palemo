import { useLingui } from "@lingui/react/macro";
import { useEffect, useRef, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { LoadingStatus, SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";
import { SettingsCard } from "@/shared/components/settings-frame";

const FIRST_FIELD =
  'input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), [role="combobox"], [role="radio"][tabindex="0"], button[role="radio"]:not([disabled])';

export function SettingsSection({
  id,
  heading,
  editing,
  onEdit,
  summary,
  pending = false,
  editLabel,
  extraAction,
  children,
}: {
  id: string;
  heading: string;
  editing: boolean;
  onEdit: (() => void) | undefined;
  summary: ReactNode;
  pending?: boolean;
  editLabel?: { text: string; name: string } | undefined;
  extraAction?: ReactNode;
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
      value={editing ? undefined : summary}
      action={
        !editing && onEdit ? (
          <div className="flex shrink-0 gap-2">
            {extraAction}
            <Button
              ref={editButtonRef}
              type="button"
              variant="outline"
              aria-label={editLabel?.name ?? t`Edit ${heading}`}
              onClick={onEdit}
            >
              {editLabel?.text ?? t`Edit`}
            </Button>
          </div>
        ) : pending ? (
          <SkeletonBlock className="h-9 w-16 rounded-lg pointer-coarse:h-11" />
        ) : null
      }
    >
      {editing ? (
        <div ref={bodyRef} className="contents">
          {children}
        </div>
      ) : null}
    </SettingsCard>
  );
}

export function SettingsSummary({ children }: { children: ReactNode }) {
  return <dl className="flex min-h-6 items-center text-sm">{children}</dl>;
}

export function SettingsSummarySkeleton() {
  return (
    <div className="flex min-h-6 items-center text-sm">
      <SkeletonText width="14rem" />
      <LoadingStatus />
    </div>
  );
}
