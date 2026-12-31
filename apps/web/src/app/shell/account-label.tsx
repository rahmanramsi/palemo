import { UserAvatar, type UserSummary } from "@/app/shell/user-summary";

export const accountButtonClass =
  "h-10 min-w-0 flex-1 gap-2 px-1.5 data-popup-open:bg-sidebar-accent";

export function AccountLabel({ user, compact = false }: { user: UserSummary; compact?: boolean }) {
  return (
    <>
      <UserAvatar text={user.initials} />
      {compact ? null : <span className="min-w-0 truncate font-medium">{user.name}</span>}
    </>
  );
}
