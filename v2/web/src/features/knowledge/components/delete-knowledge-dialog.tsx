import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { isConflictError, isNotFoundError } from "@/api/client";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { toast } from "@/components/ui/toast-manager";
import { useDeleteKnowledge } from "@/features/knowledge/mutations";
import { fetchLatestKnowledge, invalidateKnowledgeLists } from "@/features/knowledge/queries";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

export default function DeleteKnowledgeDialog({
  item,
  open,
  onOpenChange,
  onDeleted,
}: {
  item: KnowledgeDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: () => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const del = useDeleteKnowledge();
  const [error, setError] = useState<unknown>(undefined);
  const name = item.title;

  const run = async () => {
    setError(undefined);
    try {
      await del.remove(item);
      toast.add({ type: "success", title: t`“${name}” deleted` });
      onOpenChange(false);
      onDeleted();
    } catch (e) {
      if (isNotFoundError(e)) void invalidateKnowledgeLists(queryClient);
      setError(e);
    }
  };

  const loadLatest = async () => {
    setError(undefined);
    try {
      await fetchLatestKnowledge(queryClient, item.id);
    } catch (e) {
      setError(e);
    }
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setError(undefined);
        onOpenChange(next);
      }}
      title={t`Delete document “${name}”?`}
      description={t`This can’t be undone.`}
      confirmLabel={t`Delete document`}
      cancelLabel={t`Cancel`}
      destructive
      pending={del.isPending}
      onConfirm={() => void run()}
    >
      <FormErrorAlert
        error={error}
        {...(isConflictError(error) ? { onLoadLatest: () => void loadLatest() } : {})}
      />
    </ConfirmDialog>
  );
}
