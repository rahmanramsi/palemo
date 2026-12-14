import { useLingui } from "@lingui/react/macro";
import {
  LinkIcon,
  LogOutIcon,
  MoreHorizontalIcon,
  PencilIcon,
  ShieldIcon,
  UserCheckIcon,
  UserXIcon,
} from "lucide-react";

import type { User } from "@/api/generated/model/user";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { isEcopaLinked } from "@/features/users/ecopa-link";

export type UserActionKind = "name" | "role" | "status" | "ecopa" | "sessions";

/**
 * Row actions (UX §9.7). Changing your own role or status is hidden-by-disabling here and rejected
 * by the API (422 `cannot_modify_self`); the UI state is cosmetic only.
 */
export function UserRowActions({
  user,
  isSelf,
  onAction,
}: {
  user: User;
  isSelf: boolean;
  onAction: (kind: UserActionKind, user: User) => void;
}) {
  const { t } = useLingui();
  const name = user.name;
  const active = user.status === "active";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={t`Actions for ${name}`}
            className="pointer-coarse:size-11"
          />
        }
      >
        <MoreHorizontalIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={() => onAction("name", user)}>
            <PencilIcon aria-hidden="true" />
            {t`Edit name`}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={isSelf} onClick={() => onAction("role", user)}>
            <ShieldIcon aria-hidden="true" />
            {t`Edit role`}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={isSelf}
            variant={active ? "destructive" : "default"}
            onClick={() => onAction("status", user)}
          >
            {active ? <UserXIcon aria-hidden="true" /> : <UserCheckIcon aria-hidden="true" />}
            {active ? t`Deactivate user` : t`Activate user`}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onAction("ecopa", user)}>
            <LinkIcon aria-hidden="true" />
            {isEcopaLinked(user) ? t`Edit Ecopa link` : t`Link Ecopa account`}
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => onAction("sessions", user)}>
          <LogOutIcon aria-hidden="true" />
          {t`Sign user out of all devices`}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
