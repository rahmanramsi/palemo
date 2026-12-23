import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { Suspense } from "react";

import { railAccountClass } from "@/app/shell/row-class";
import { UserAvatar, useUserSummary } from "@/app/shell/user-summary";
import { lazyWithRetry } from "@/shared/lib/lazy";

const RailAccountMenuImpl = lazyWithRetry(() =>
  import("@/app/shell/user-menu").then((m) => ({ default: m.RailAccountMenu })),
);

export function RailAccountMenu() {
  const { t } = useLinguiMacro();
  const user = useUserSummary();
  const name = user.name;
  const initials = user.initials;
  const placeholder = (
    <button
      type="button"
      aria-label={t`${initials}, account menu for ${name}`}
      className={railAccountClass}
    >
      <UserAvatar text={initials} />
    </button>
  );
  return (
    <Suspense fallback={placeholder}>
      <RailAccountMenuImpl />
    </Suspense>
  );
}
