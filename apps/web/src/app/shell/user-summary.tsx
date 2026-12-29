import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";

import { roleLabels } from "@/app/shell/shell-model";
import { useSession } from "@/app/session";
import { initialsOf } from "@/shared/lib/initials";

export type UserSummary = ReturnType<typeof useUserSummary>;

export function useUserSummary() {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const { me, role, isRolePreview } = useSession();
  const name =
    me?.user.name || (import.meta.env.DEV && isRolePreview ? "Preview user" : t`Not signed in`);
  const roleName = role ? i18n._(roleLabels[role]) : null;
  const roleText =
    roleName && me?.permissions.manage_platform === true
      ? t`${roleName} · Platform admin`
      : roleName;
  return {
    name,
    email: me?.user.email || null,
    roleText,
    isRolePreview,
    signedIn: me !== null,
    initials: initialsOf(name),
  };
}

export function UserAvatar({ text }: { text: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent font-heading text-xs font-bold text-accent-foreground"
    >
      {text}
    </span>
  );
}
