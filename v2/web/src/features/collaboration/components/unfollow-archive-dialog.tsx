import { useLingui } from "@lingui/react/macro";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

export function UnfollowArchiveDialog({
  open,
  onOpenChange,
  onChoose,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChoose: (withSubtasks: boolean) => void;
}) {
  const { t } = useLingui();
  const choose = (withSubtasks: boolean) => {
    onChoose(withSubtasks);
    onOpenChange(false);
  };
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t`Unfollow & archive`}
      confirmLabel={t`This task only`}
      onConfirm={() => choose(false)}
      secondaryAction={
        <Button type="button" variant="outline" onClick={() => choose(true)}>
          {t`With all sub-tasks`}
        </Button>
      }
    />
  );
}
