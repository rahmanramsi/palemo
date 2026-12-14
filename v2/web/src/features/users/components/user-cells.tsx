import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";

import type { User } from "@/api/generated/model/user";
import { Badge } from "@/components/ui/badge";
import { isEcopaLinked } from "@/features/users/ecopa-link";
import { initialsOf, roleLabels, statusLabels } from "@/features/users/labels";
import { divisionNames, type DivisionLookup } from "@/shared/lookups/divisions";

export function UserAvatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent font-heading text-xs font-bold text-accent-foreground"
    >
      {initialsOf(name)}
    </span>
  );
}

export function UserName({ user, isSelf }: { user: User; isSelf: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <UserAvatar name={user.name} />
      <span className="min-w-0 truncate font-medium" title={user.name}>
        {user.name}
      </span>
      {isSelf ? <SelfBadge /> : null}
      {isEcopaLinked(user) ? <EcopaLinkedBadge /> : null}
    </span>
  );
}

/** Text badge (not color only): the account signs in through Ecopa (`User.ecopa_linked`). */
function EcopaLinkedBadge() {
  const { t } = useLinguiMacro();
  return (
    <Badge variant="outline" className="shrink-0" title={t`Linked to Ecopa`}>
      <span aria-hidden="true">Ecopa</span>
      <span className="sr-only">{t`Linked to Ecopa`}</span>
    </Badge>
  );
}

function SelfBadge() {
  const { t } = useLinguiMacro();
  // Marks the signed-in admin's own row.
  return <Badge variant="outline">{t`You`}</Badge>;
}

/** Role; a platform admin (`is_platform_admin`, granted in Ecopa) gets it on a second line. */
export function RoleText({ user }: { user: User }) {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  if (!user.is_platform_admin) return <>{i18n._(roleLabels[user.role])}</>;
  return (
    <span className="grid">
      <span>{i18n._(roleLabels[user.role])}</span>
      <span className="text-xs text-muted-foreground">{t`Platform admin`}</span>
    </span>
  );
}

export function StatusBadge({ user }: { user: User }) {
  const { i18n } = useLingui();
  return (
    <Badge variant={user.status === "active" ? "secondary" : "destructive"}>
      {i18n._(statusLabels[user.status])}
    </Badge>
  );
}

/** Division names of a user (resolved from the shared lookup), or a muted "No division". */
export function UserDivisions({
  user,
  lookup,
  failed = false,
  className = "block truncate",
}: {
  user: User;
  lookup: DivisionLookup | undefined;
  /** The lookup failed (the filters show the error with retry): show a dash, not a blank. */
  failed?: boolean;
  className?: string;
}) {
  const { t } = useLinguiMacro();
  if (user.division_ids.length === 0) {
    return <span className="text-muted-foreground">{t`No division`}</span>;
  }
  // Until the lookup arrives keep the line's height; unknown ids are counted, not hidden. One line
  // (truncated, full list in `title`), so the row height does not change when names arrive.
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
