import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { isConflictError } from "@/api/client";
import type { User } from "@/api/generated/model/user";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/components/ui/toast-manager";
import { EcopaLinkDialog } from "@/features/users/components/ecopa-link-dialog";
import { EditUserNameDialog } from "@/features/users/components/edit-user-name-dialog";
import type { UserActionKind } from "@/features/users/components/user-row-actions";
import {
  choiceOf,
  roleDescriptions,
  tenantRoleChoiceLabels,
  tenantRoleChoices,
  tenantRoleOf,
  type TenantRoleChoice,
} from "@/features/users/labels";
import { usePatchUser, useSignOutUserEverywhere } from "@/features/users/mutations";
import { fetchLatestUser } from "@/features/users/queries";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

type Props = {
  kind: UserActionKind;
  user: User;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

function useLatestUser(initial: User) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(initial);
  const [loadError, setLoadError] = useState<unknown>(undefined);
  const loadLatest = async () => {
    try {
      setUser(await fetchLatestUser(queryClient, user.id));
      setLoadError(undefined);
      return true;
    } catch (e) {
      setLoadError(e);
      return false;
    }
  };
  return { user, loadLatest, loadError };
}

function ChangeRoleDialog({ user: initial, open, onOpenChange }: Omit<Props, "kind">) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const labelId = useId();
  const latest = useLatestUser(initial);
  const { user } = latest;
  const [role, setRole] = useState<TenantRoleChoice>(choiceOf(initial.tenant_role));
  const update = usePatchUser();
  const name = user.name;
  const roleName = i18n._(tenantRoleChoiceLabels[role]);
  const changed = role !== choiceOf(user.tenant_role);
  const description = role === "none" ? null : i18n._(roleDescriptions[role]);
  const [sameRole, setSameRole] = useState(false);
  const errorId = `${labelId}-error`;

  const confirm = async () => {
    if (!changed) {
      setSameRole(true);
      document.getElementById(`${labelId}-trigger`)?.focus();
      return;
    }
    try {
      await update.patch(user, { tenant_role: tenantRoleOf(role) });
      toast.add({ type: "success", title: t`${name} is now ${roleName}` });
      onOpenChange(false);
    } catch {}
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={changed ? t`Change ${name}’s role to ${roleName}?` : t`Edit ${name}’s role`}
      description={t`${name} will be signed out of all devices.`}
      confirmLabel={t`Save role`}
      pending={update.isPending}
      onConfirm={() => void confirm()}
    >
      <div className="grid gap-1.5">
        <Label id={labelId}>{t`New role`}</Label>
        <Select
          value={role}
          onValueChange={(value) => {
            if (value) setRole(value as TenantRoleChoice);
            setSameRole(false);
            update.reset();
          }}
          items={tenantRoleChoices.map((value) => ({
            value,
            label: i18n._(tenantRoleChoiceLabels[value]),
          }))}
        >
          <SelectTrigger
            id={`${labelId}-trigger`}
            aria-labelledby={labelId}
            aria-invalid={sameRole || undefined}
            aria-describedby={sameRole ? errorId : undefined}
            className="w-full"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {tenantRoleChoices.map((value) => (
              <SelectItem key={value} value={value}>
                {i18n._(tenantRoleChoiceLabels[value])}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {sameRole ? (
          <p id={errorId} role="alert" className="text-sm font-medium text-destructive">
            {t`Choose a different role`}
          </p>
        ) : null}
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      <FormErrorAlert
        error={update.error ?? latest.loadError}
        {...(isConflictError(update.error)
          ? { onLoadLatest: () => void latest.loadLatest().then((ok) => ok && update.reset()) }
          : {})}
      />
    </ConfirmDialog>
  );
}

function ChangeStatusDialog({ user: initial, open, onOpenChange }: Omit<Props, "kind">) {
  const { t } = useLingui();
  const latest = useLatestUser(initial);
  const { user } = latest;
  const update = usePatchUser();
  const name = user.name;
  const deactivate = user.status === "active";

  const confirm = async () => {
    const status = deactivate ? "disabled" : "active";
    const successTitleBuiltBeforeTry = deactivate ? t`${name} deactivated` : t`${name} activated`;
    try {
      await update.patch(user, { status });
      toast.add({ type: "success", title: successTitleBuiltBeforeTry });
      onOpenChange(false);
    } catch {}
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={deactivate ? t`Deactivate ${name}?` : t`Activate ${name}?`}
      description={
        deactivate
          ? t`${name} will be signed out and can’t sign in until activated again.`
          : t`${name} can sign in again.`
      }
      confirmLabel={deactivate ? t`Deactivate user` : t`Activate user`}
      destructive={deactivate}
      pending={update.isPending}
      onConfirm={() => void confirm()}
    >
      <FormErrorAlert
        error={update.error ?? latest.loadError}
        {...(isConflictError(update.error)
          ? { onLoadLatest: () => void latest.loadLatest().then((ok) => ok && update.reset()) }
          : {})}
      />
    </ConfirmDialog>
  );
}

function SignOutEverywhereDialog({ user, open, onOpenChange }: Omit<Props, "kind">) {
  const { t } = useLingui();
  const sessions = useSignOutUserEverywhere();
  const name = user.name;

  const confirm = async () => {
    try {
      await sessions.signOut(user.id);
      toast.add({ type: "success", title: t`${name} signed out of all devices` });
      onOpenChange(false);
    } catch {}
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t`Sign ${name} out of all devices?`}
      description={t`${name} will need to sign in again on every device.`}
      confirmLabel={t`Sign user out of all devices`}
      destructive
      pending={sessions.isPending}
      onConfirm={() => void confirm()}
    >
      <FormErrorAlert error={sessions.error} />
    </ConfirmDialog>
  );
}

export default function UserActionDialog({ kind, ...props }: Props) {
  if (kind === "name") return <EditUserNameDialog {...props} />;
  if (kind === "role") return <ChangeRoleDialog {...props} />;
  if (kind === "status") return <ChangeStatusDialog {...props} />;
  if (kind === "ecopa") return <EcopaLinkDialog {...props} />;
  return <SignOutEverywhereDialog {...props} />;
}
