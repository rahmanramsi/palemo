import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { ArchiveRestoreIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { isConflictError, isProblem } from "@/api/client";
import type { Division } from "@/api/generated/model/division";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import { unarchiveDivisionAction } from "@/features/org/mutations";
import { fetchLatestDivision, invalidateDivisionLists } from "@/features/org/queries";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";
import { ArchivedBadge } from "@/shared/display/archived-badge";
import { cn } from "@/shared/lib/utils";

export function ArchivedRow({ division, className }: { division: Division; className?: string }) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const showError = useActionErrorToast();
  const [restoring, setRestoring] = useState(false);
  const focusAfterRestore = useRef(false);
  const archivedAt = division.archived_at;
  const archived = archivedAt !== null;

  useEffect(() => {
    if (archived || !focusAfterRestore.current) return;
    focusAfterRestore.current = false;
    document.getElementById(PAGE_HEADING_ID)?.focus();
  }, [archived]);

  const restore = async () => {
    if (restoring) return;
    setRestoring(true);
    const name = division.name;
    focusAfterRestore.current = true;
    try {
      await unarchiveDivisionAction(queryClient, division);
      toast.add({ type: "success", title: t`${name} restored` });
    } catch (e) {
      if (isConflictError(e) || isProblem(e, "division_not_archived", 409)) {
        void invalidateDivisionLists(queryClient);
        const latest = await fetchLatestDivision(queryClient, division.id).catch(() => undefined);
        if (latest && latest.archived_at === null) {
          toast.add({ type: "info", title: t`${name} is already active` });
          return;
        }
      }
      focusAfterRestore.current = false;
      showError(e, () => fetchLatestDivision(queryClient, division.id));
    } finally {
      setRestoring(false);
    }
  };

  if (archivedAt === null) return null;
  return (
    <div className={cn("flex min-h-9 flex-wrap items-center justify-between gap-3", className)}>
      <ArchivedBadge archivedAt={archivedAt} />
      {division.permissions.can_archive === true ? (
        <Button
          variant="outline"
          onClick={() => void restore()}
          disabled={restoring}
          aria-busy={restoring || undefined}
          className="pointer-coarse:h-11"
        >
          <ArchiveRestoreIcon aria-hidden="true" data-icon="inline-start" />
          {t`Restore`}
        </Button>
      ) : null}
    </div>
  );
}
