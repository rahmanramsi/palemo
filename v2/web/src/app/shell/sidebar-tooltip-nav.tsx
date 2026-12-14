import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { PanelLeftCloseIcon, PanelLeftOpenIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { writePreference } from "@/app/preferences-storage";
import { SidebarLink, SidebarNavLists, type SidebarNavProps } from "@/app/shell/sidebar-link";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * Sidebar nav with label tooltips for the icon rail (md–lg, and the collapsed sidebar from lg),
 * plus the collapse toggle and its Mod+B shortcut. Lazy (default export): Base UI Tooltip,
 * floating-ui and the toggle stay out of the initial bundle; the plain lists render until this
 * loads. The toggle appears at the bottom of the nav, in empty space, so nothing moves.
 */
export default function SidebarTooltipNav(props: SidebarNavProps) {
  const { i18n } = useLingui();
  return (
    <TooltipProvider>
      <SidebarNavLists
        {...props}
        renderItem={(item) => (
          <Tooltip>
            <TooltipTrigger render={<SidebarLink item={item} />} />
            <TooltipContent side="right" data-sidebar-tip="">
              {i18n._(item.label)}
            </TooltipContent>
          </Tooltip>
        )}
      />
      <SidebarToggle />
    </TooltipProvider>
  );
}

// UI preference only (not a secret). Mirrored in public/theme-init.js, which applies it to <html>
// before first paint; base.css turns the lg sidebar into the icon rail while it is "collapsed".
const SIDEBAR_KEY = "palemo-sidebar";
const LG_QUERY = "(width >= 64rem)";
const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);

function isEditable(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.closest("input, textarea, select") !== null)
  );
}

/** Collapse/expand toggle (UX §4.1), shown from lg where the sidebar has both states. */
function SidebarToggle() {
  const { t } = useLinguiMacro();
  const root = document.documentElement;
  const [collapsed, setCollapsed] = useState(() => root.dataset["sidebar"] === "collapsed");

  const toggle = () => {
    const next = root.dataset["sidebar"] !== "collapsed";
    root.dataset["sidebar"] = next ? "collapsed" : "expanded";
    writePreference(SIDEBAR_KEY, next ? "collapsed" : "expanded");
    setCollapsed(next);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== "b" ||
        !(isMac ? event.metaKey : event.ctrlKey) ||
        event.altKey ||
        event.shiftKey ||
        event.repeat ||
        isEditable(event.target) ||
        !window.matchMedia(LG_QUERY).matches
      )
        return;
      event.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const Icon = collapsed ? PanelLeftOpenIcon : PanelLeftCloseIcon;
  const shortcut = isMac ? "⌘B" : "Ctrl+B";
  return (
    <div className="mt-auto hidden pt-4 lg:block">
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              aria-label={t`Sidebar`}
              aria-expanded={!collapsed}
              aria-keyshortcuts={isMac ? "Meta+B" : "Control+B"}
              onClick={toggle}
              className="press flex min-h-11 w-full items-center justify-center rounded-lg px-3 py-2.5 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            />
          }
        >
          <Icon aria-hidden="true" className="size-[1.125rem] shrink-0 rtl:-scale-x-100" />
        </TooltipTrigger>
        <TooltipContent side="right">
          {collapsed ? t`Expand sidebar` : t`Collapse sidebar`}
          <kbd data-slot="kbd" className="font-sans text-background/80">
            {shortcut}
          </kbd>
        </TooltipContent>
      </Tooltip>
    </div>
  );
}
