import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";

import type { User } from "@/api/generated/model/user";
import { Badge } from "@/components/ui/badge";
import { isEcopaLinked } from "@/features/users/ecopa-link";
import { roleLabels, statusLabels } from "@/features/users/labels";
import { divisionNames, type DivisionLookup } from "@/shared/lookups/divisions";

export function UserName({ user, isSelf }: { user: User; isSelf: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <span className="min-w-0 truncate font-medium" title={user.name}>
        {user.name}
      </span>
      {isSelf ? <SelfBadge /> : null}
      {isEcopaLinked(user) ? <EcopaLinkedBadge /> : null}
    </span>
  );
}

function EcopaLinkedBadge() {
  const { t } = useLinguiMacro();
  return (
    <span className="shrink-0 text-xs text-muted-foreground" title={t`Linked to Ecopa`}>
      <span aria-hidden="true">Ecopa</span>
      <span className="sr-only">{t`Linked to Ecopa`}</span>
    </span>
  );
}

function SelfBadge() {
  const { t } = useLinguiMacro();
  return <Badge variant="outline">{t`You`}</Badge>;
}

export function RoleText({ user }: { user: User }) {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const role = user.tenant_role ? (
    i18n._(roleLabels[user.tenant_role])
  ) : (
    <span className="sr-only">{t`No organization role`}</span>
  );
  if (!user.is_platform_admin) return <>{role}</>;
  return (
    <span className="grid">
      <span>{role}</span>
      <span className="text-xs text-muted-foreground">{t`Platform admin`}</span>
    </span>
  );
}

export function StatusBadge({ user }: { user: User }) {
  const { i18n } = useLingui();
  if (user.status === "active")
    return <span className="sr-only">{i18n._(statusLabels[user.status])}</span>;
  return <Badge variant="destructive">{i18n._(statusLabels[user.status])}</Badge>;
}

export function UserDivisions({
  user,
  lookup,
  failed = false,
  className = "block truncate",
}: {
  user: User;
  lookup: DivisionLookup | undefined;
  failed?: boolean;
  className?: string;
}) {
  const { t } = useLinguiMacro();
  if (user.division_ids.length === 0) {
    return <span className="text-muted-foreground">{t`No division`}</span>;
  }
  if (!lookup)
    return failed ? (
      <span className="text-muted-foreground">–</span>
    ) : (
      <span aria-hidden="true">&nbsp;</span>
    );
  const names = divisionNames(lookup, user.division_ids);
  const unknown = user.division_ids.length - names.length;
  const text = unknown > 0 ? [...names, t`${unknown} more`].join(", ") : names.join(", ");
  return (
    <span className={className} title={text}>
      {text}
    </span>
  );
}
