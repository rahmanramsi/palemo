import { useState, type MouseEvent, type ReactElement, type ReactNode } from "react";

import { ShellLink, type ShellLinkTarget } from "@/app/shell/shell-link";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { isPlainClick } from "@/shared/lib/plain-click";

export interface NavSubItem {
  key: string;
  label: string;
  link: ShellLinkTarget;
  current: boolean;
}

const HOVER_DELAY_MS = 150;
const CLOSE_DELAY_MS = 100;

export default function NavSubmenu({
  label,
  items,
  active,
  trigger,
  children,
}: {
  label: string;
  items: readonly NavSubItem[];
  active: boolean;
  trigger: (onClick: (event: MouseEvent) => void) => ReactElement;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const onClick = (event: MouseEvent) => {
    if (!isPlainClick(event)) return;
    if (active) event.preventDefault();
    else setOpen(false);
  };
  return (
    <DropdownMenu
      open={open}
      modal={false}
      onOpenChange={(next, details) => {
        if (next && details.reason === "trigger-press") {
          const event = details.event;
          const opensElsewhere = "metaKey" in event && (event.metaKey || event.ctrlKey);
          if (!active || opensElsewhere) {
            details.cancel();
            return;
          }
        }
        setOpen(next);
      }}
    >
      <DropdownMenuTrigger
        nativeButton={false}
        openOnHover
        delay={HOVER_DELAY_MS}
        closeDelay={CLOSE_DELAY_MS}
        render={trigger(onClick)}
      >
        {children}
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="start" sideOffset={8} className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{label}</DropdownMenuLabel>
          {items.map((item) => (
            <DropdownMenuItem
              key={item.key}
              render={<ShellLink link={item.link} current={item.current ? "page" : null} />}
              className="aria-[current=page]:font-medium"
            >
              {item.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
