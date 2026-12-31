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
    itemType: target.itemType,
    divisionId: target.divisionId,
    activeDivisionId: me?.active_division_id,
    parentTaskId: target.parentTaskId ?? null,
  });
}

function usePinLabel(itemType: PinItemType, pinned: boolean): string {
  const { t } = useLingui();
  if (itemType === "task") return pinned ? t`Unpin task` : t`Pin task`;
  if (itemType === "knowledge") return pinned ? t`Unpin document` : t`Pin document`;
  return pinned ? t`Unpin project` : t`Pin project`;
}

export function usePinDetailAction(target: PinTarget): DetailAction | null {
  const pinnable = usePinnable(target);
  const toggle = usePinToggle(target.itemType, target.itemId);
  const label = usePinLabel(target.itemType, toggle.pinned);
  if (!pinnable || !toggle.ready) return null;
  return {
    id: "pin",
    label,
    icon: toggle.pinned ? PinOffIcon : PinIcon,
    onSelect: () => void toggle.toggle(),
  };
}

function PinMenuItem({ itemType, itemId }: Pick<PinTarget, "itemType" | "itemId">) {
  const toggle = usePinToggle(itemType, itemId);
  const label = usePinLabel(itemType, toggle.pinned);
  if (!toggle.ready) return null;
  return (
    <ContextMenuItem onClick={() => void toggle.toggle()}>
      {toggle.pinned ? <PinOffIcon aria-hidden="true" /> : <PinIcon aria-hidden="true" />}
      {label}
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
