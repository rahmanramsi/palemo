// Lazy chunk: confirmations for complete / reopen / cancel / reactivate / delete a project (UX §6.4).
// Cancel asks for a required reason (project-cancel-dialog.tsx).
// Complete (→ `completed`), reopen and reactivate (→ `active`) and cancel are PATCH `status` with
// If-Match (409 `project_has_open_tasks` / `project_has_pending_reviews` while completing is blocked); delete is only offered while the project has no
// tasks (the API answers 409 `project_has_tasks` otherwise).
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { isConflictError, isPreconditionRequiredError } from "@/api/client";
import type { ProjectDetail } from "@/api/generated/model/projectDetail";
import { reportError } from "@/app/error-reporter";
import { toast } from "@/components/ui/toast-manager";
import ProjectCancelDialog from "@/features/projects/components/project-cancel-dialog";
import { useDeleteProject, useUpdateProject } from "@/features/projects/mutations";
import { fetchLatestProject } from "@/features/projects/queries";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

export type ProjectStatusAction = "complete" | "reopen" | "cancel" | "reactivate" | "delete";

const nextStatus = {
  complete: "completed",
  reopen: "active",
  reactivate: "active",
} as const;

type DialogProps = {
  /** Live record from the query cache: after "Load latest version" it carries the new version. */
  project: ProjectDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export default function ProjectStatusDialog({
  action,
  ...props
}: DialogProps & { action: ProjectStatusAction }) {
  if (action === "cancel") return <ProjectCancelDialog {...props} />;
  return <StatusConfirmDialog action={action} {...props} />;
}

function StatusConfirmDialog({
  action,
  project,
  open,
  onOpenChange,
}: DialogProps & { action: Exclude<ProjectStatusAction, "cancel"> }) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const update = useUpdateProject();
  const del = useDeleteProject();
  const [error, setError] = useState<unknown>(undefined);
  const pending = update.isPending || del.isPending;
  const name = project.name;

  const run = async () => {
    setError(undefined);
    // Built before `try`: the React Compiler skips conditionals inside try/catch.
    const done = action === "complete" ? t`Project completed` : t`Project reactivated`;
    try {
      if (action === "delete") {
        await del.remove(project);
        toast.add({ type: "success", title: t`Project “${name}” deleted` });
        onOpenChange(false);
        const id = project.id;
        void navigate({ to: "/projects" }).then(() => del.forget(id));
        return;
      }
      await update.save(project, { status: nextStatus[action] });
      toast.add({ type: "success", title: done });
      onOpenChange(false);
    } catch (e) {
      if (isPreconditionRequiredError(e)) reportError(e);
      setError(e);
    }
  };

  const copy = {
    complete: {
      title: t`Complete project “${name}”?`,
      description: t`All tasks must be done or rejected. The project becomes view only.`,
      confirm: t`Complete project`,
    },
    reopen: {
      title: t`Reopen project “${name}”?`,
      description: t`Its tasks can be changed again.`,
      confirm: t`Reopen project`,
    },
    reactivate: {
      title: t`Reactivate project “${name}”?`,
      description: t`Its tasks can be worked on and changed again.`,
      confirm: t`Reactivate project`,
    },
    delete: {
      title: t`Delete project “${name}”?`,
      description: t`This can’t be undone.`,
      confirm: t`Delete project`,
    },
  }[action];

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setError(undefined);
        onOpenChange(next);
      }}
      title={copy.title}
      description={copy.description}
      confirmLabel={copy.confirm}
      cancelLabel={t`Cancel`}
      destructive={action === "delete"}
      pending={pending}
      onConfirm={() => void run()}
    >
      <FormErrorAlert
        error={error}
        {...(isConflictError(error)
          ? {
              onLoadLatest: () => {
                setError(undefined);
                void fetchLatestProject(queryClient, project.id);
              },
            }
          : {})}
      />
    </ConfirmDialog>
  );
}
