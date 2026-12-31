import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useId, useState } from "react";

import { useListTasks } from "@/api/generated/endpoints/tasks/tasks";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { problemMessage } from "@/api/problem-messages";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useOfferPatchUndo } from "@/features/tasks/inline/use-offer-patch-undo";
import { usePatchTask } from "@/features/tasks/mutations";
import { parentCandidates } from "@/features/tasks/subtasks/subtask-model";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";
import { REMOTE_LIMIT, RemoteSelectControl, useRemoteSearch } from "@/shared/pickers/remote-select";

const SEARCH_STALE_MS = 30_000;

export default function ParentDialog({
  task,
  open,
  onClose,
}: {
  task: TaskDetail;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const id = useId();
  const errorId = useId();
  const [value, setValue] = useState<string | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const search = useRemoteSearch(value, undefined);
  const { patch, isPending } = usePatchTask();
  const offerUndo = useOfferPatchUndo();
  const result = useListTasks(
    { division_id: task.division_id, limit: REMOTE_LIMIT, ...(search.q ? { q: search.q } : {}) },
    { query: { enabled: open && search.open, staleTime: SEARCH_STALE_MS } },
  );
  const options = result.data
    ? parentCandidates(task, result.data.items).map((row) => ({
        value: row.id,
        label: `${row.key} ${row.title}`,
      }))
    : undefined;
  const pick = (next: string | undefined) => {
    setValue(next);
    setError(null);
    if (!next) return;
    patch(task, { parent_task_id: next })
      .then((updated) => {
        const undoRestoresAll =
          updated.permissions?.can_set_parent === true &&
          updated.project_id === task.project_id &&
          updated.kpi_id === task.kpi_id;
        offerUndo({
          title: t`Made a sub-task`,
          task: updated,
          changes: undoRestoresAll ? { parent_task_id: null } : null,
        });
        onClose();
      })
      .catch((e: unknown) => {
        setError(e);
        setValue(undefined);
      });
  };
  return (
    <ResponsiveDialog open={open} onClose={onClose} title={t`Make sub-task`}>
      <OverlayBody>
        <div className="grid gap-2">
          <Label htmlFor={id}>{t`Parent task`}</Label>
          <RemoteSelectControl
            id={id}
            search={search}
            options={options}
            isFetching={result.isFetching}
            error={result.error}
            value={value}
            disabled={isPending}
            placeholder={t`Title or number`}
            noneText={t`No tasks`}
            triggerLabel={t`Show tasks`}
            fallbackTitle={t`Parent task`}
            {...(error ? { "aria-invalid": true, "aria-describedby": errorId } : {})}
            onValueChange={pick}
          />
          {error ? (
            <p id={errorId} role="alert" className="text-sm text-destructive">
              {i18n._(problemMessage(error))}
            </p>
          ) : null}
        </div>
      </OverlayBody>
      <OverlayFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t`Cancel`}
        </Button>
      </OverlayFooter>
    </ResponsiveDialog>
  );
}
