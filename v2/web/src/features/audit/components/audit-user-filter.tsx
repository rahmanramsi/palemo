import { useLingui } from "@lingui/react/macro";
import { XIcon } from "lucide-react";

import { useGetUser } from "@/api/generated/endpoints/users/users";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { HelpPopover } from "@/shared/display/help-popover";

export function AuditUserFilter({ userId }: { userId: string }) {
  const { t } = useLingui();
  const list = useListSearch();
  const user = useGetUser(userId, { query: { retry: false, staleTime: 60_000 } });
  const name = user.data?.name ?? (user.isPending ? "…" : t`Selected user`);
  const label = t`User`;
  return (
    <div className="flex w-fit max-w-full items-center gap-2 rounded-lg border bg-card py-1 pr-1 pl-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{name}</span>
      <HelpPopover label={label} className="-my-1">
        {t`Events about this user and events by this user`}
      </HelpPopover>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t`Remove user filter`}
              className="pointer-coarse:size-11"
              onClick={() => list.clearFilters(["user_id"])}
            />
          }
        >
          <XIcon aria-hidden="true" />
        </TooltipTrigger>
        <TooltipContent>{t`Remove user filter`}</TooltipContent>
      </Tooltip>
    </div>
  );
}
