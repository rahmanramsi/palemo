// Lazy chunk: "Edit supervisors" (D-7: one field → responsive dialog, URL `?supervisors=edit`).
// PUT /divisions/{id}/supervisors with the complete set and If-Match from the division version.
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { isApiError, isPreconditionRequiredError } from "@/api/client";
import type { Division } from "@/api/generated/model/division";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { reportError } from "@/app/error-reporter";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import { useSetDivisionSupervisors } from "@/features/org/mutations";
import { fetchLatestDivision } from "@/features/org/queries";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";
import { PeoplePicker } from "@/shared/pickers/people-picker";
import { sameIds } from "@/shared/pickers/same-ids";

/** Max supervisors per division (contract: DivisionSupervisorsPut.user_ids maxItems 50). */
const MAX_SUPERVISORS = 50;
/** `GET /people?role=supervisor`: only supervisors can supervise a division. */
const supervisorFilters = { role: "supervisor" } as const;

export default function SupervisorsDialog({
  division,
  open,
  onClose,
}: {
  /** Live record from the query cache. */
  division: Division;
  open: boolean;
  onClose: (options?: { force?: boolean }) => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const supervisors = useSetDivisionSupervisors();
  // Local edits; null = what the server has.
  const [draft, setDraft] = useState<UserSummary[] | null>(null);
  const [error, setError] = useState<unknown>(undefined);
  // The version sent in If-Match: the one the user saw when the dialog opened, so a background
  // refetch never hides someone else's save; replaced only by "Load latest version".
  const [pinned, setPinned] = useState(() => ({ id: division.id, version: division.version }));
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setPinned({ id: division.id, version: division.version });
  }

  const value = draft ?? division.supervisors;
  const dirty = draft !== null && !sameIds(draft, division.supervisors);
  const tooMany = value.length > MAX_SUPERVISORS;

  const save = async () => {
    if (supervisors.isPending || tooMany) return;
    if (!dirty) return onClose({ force: true });
    setError(undefined);
    try {
      await supervisors.save(
        pinned,
        value.map((p) => p.id),
      );
      toast.add({ type: "success", title: t`Supervisors saved` });
      onClose({ force: true });
    } catch (e) {
      if (isPreconditionRequiredError(e)) reportError(e);
      setError(e);
    }
  };

  return (
    <ResponsiveDialog open={open} onClose={onClose} title={t`Edit supervisors`} dirty={dirty}>
      <form
        className="contents"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <OverlayBody>
          <FormErrorAlert
            error={error}
            unmappedFieldErrors={isApiError(error) ? error.errors : []}
            onLoadLatest={() => {
              setError(undefined);
              // Keep the user's selection; the next save uses the latest version.
              void fetchLatestDivision(queryClient, division.id).then(
                (latest) => setPinned({ id: latest.id, version: latest.version }),
                () => undefined,
              );
            }}
          />
          <PeoplePicker
            label={t`Supervisors`}
            description={t`Up to 50 users with the Supervisor role`}
            value={value}
            onValueChange={(next) => {
              setError(undefined);
              setDraft(next);
            }}
            multiple
            filters={supervisorFilters}
          />
        </OverlayBody>
        <OverlayFooter>
          <Button type="button" variant="outline" onClick={() => onClose()}>
            {t`Cancel`}
          </Button>
          <Button type="submit" aria-disabled={supervisors.isPending || tooMany || undefined}>
            {supervisors.isPending ? t`Saving…` : t`Save supervisors`}
          </Button>
        </OverlayFooter>
      </form>
    </ResponsiveDialog>
  );
}
