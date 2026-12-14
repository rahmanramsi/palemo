// Lazy chunk: confirm DELETE /platform/ecopa/api-token.
import { useLingui } from "@lingui/react/macro";

import { toast } from "@/components/ui/toast-manager";
import { useDeleteApiToken } from "@/features/ecopa/mutations";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

export default function DeleteTokenDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLingui();
  const remove = useDeleteApiToken();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (remove.isPending) return;
        if (!next) remove.reset();
        onOpenChange(next);
      }}
      title={t`Delete the Ecopa API token?`}
      description={t`Account sync with Ecopa stops until a new token is saved; sign-in with Ecopa keeps working.`}
      confirmLabel={t`Delete API token`}
      destructive
      pending={remove.isPending}
      onConfirm={() =>
        remove.mutate(undefined, {
          onSuccess: () => {
            toast.add({ type: "success", title: t`API token deleted` });
            onOpenChange(false);
          },
        })
      }
    >
      <FormErrorAlert error={remove.error ?? undefined} />
    </ConfirmDialog>
  );
}
