// Lazy chunk (ConfirmDialog pulls in the alert dialog): "Sign out of all devices" confirmation, opened
// from the account menu (user-menu.tsx) and the phone "More" sheet (more-sheet.tsx).
import { useLingui } from "@lingui/react/macro";

import { useSignOut } from "@/app/sign-out";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

export default function SignOutAllDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLingui();
  const signOut = useSignOut();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!signOut.isPending) onOpenChange(next);
      }}
      title={t`Sign out of all devices?`}
      description={t`Every session ends, including this one.`}
      confirmLabel={t`Sign out of all devices`}
      destructive
      pending={signOut.isPending}
      onConfirm={() => signOut.mutate("all_devices")}
    />
  );
}
