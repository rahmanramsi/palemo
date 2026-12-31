import { UserAvatar, type UserSummary } from "@/app/shell/user-summary";

export const accountButtonClass =
  "h-10 min-w-0 flex-1 gap-2 px-1.5 group-data-[collapsible=icon]:justify-center data-popup-open:bg-sidebar-accent";

export function AccountLabel({ user }: { user: UserSummary }) {
  return (
    <>
      <UserAvatar text={user.initials} />
      <span className="min-w-0 truncate font-medium group-data-[collapsible=icon]:hidden">
        {user.name}
      </span>
    </>
  );
}
