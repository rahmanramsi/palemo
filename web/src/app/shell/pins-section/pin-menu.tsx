import { useLingui } from "@lingui/react/macro";
import { PinIcon, PinOffIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { PinItemType } from "@/api/generated/model/pinItemType";
import { useSession } from "@/app/session";
import { canPinItem } from "@/app/shell/pins-section/model";
import { usePinToggle } from "@/app/shell/pins-section/queries";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import type { DetailAction } from "@/shared/detail/detail-actions";

export interface PinTarget {
  itemType: PinItemType;
  itemId: string;
  divisionId: string;
  parentTaskId?: string | null;
}

function usePinnable(target: PinTarget): boolean {
  const { me } = useSession();
  return canPinItem({
    divisionId: target.divisionId,
    activeDivisionId: me?.active_division_id,
    parentTaskId: target.parentTaskId ?? null,
  });
}

export function usePinDetailAction(target: PinTarget): DetailAction | null {
  const { t } = useLingui();
  const pinnable = usePinnable(target);
  const toggle = usePinToggle(target.itemType, target.itemId);
  if (!pinnable || !toggle.ready) return null;
  return {
    id: "pin",
    label: toggle.pinned ? t`Unpin` : t`Pin`,
    icon: toggle.pinned ? PinOffIcon : PinIcon,
    onSelect: () => void toggle.toggle(),
  };
}

function PinMenuItem({ itemType, itemId }: Pick<PinTarget, "itemType" | "itemId">) {
  const { t } = useLingui();
  const toggle = usePinToggle(itemType, itemId);
  if (!toggle.ready) return null;
  return (
    <ContextMenuItem onClick={() => void toggle.toggle()}>
      {toggle.pinned ? <PinOffIcon aria-hidden="true" /> : <PinIcon aria-hidden="true" />}
      {toggle.pinned ? t`Unpin` : t`Pin`}
    </ContextMenuItem>
  );
}

export function PinContextMenu({ children, ...target }: PinTarget & { children: ReactNode }) {
  const pinnable = usePinnable(target);
  if (!pinnable) return <>{children}</>;
  return (
    <ContextMenu>
      <ContextMenuTrigger className="flex min-w-0 flex-1">{children}</ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        <PinMenuItem itemType={target.itemType} itemId={target.itemId} />
      </ContextMenuContent>
    </ContextMenu>
  );
}
