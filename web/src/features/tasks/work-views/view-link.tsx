import { useRouter } from "@tanstack/react-router";
import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from "react";

import type { RailCurrent } from "@/app/shell/shell-model";
import { workViewSearch, type WorkViewId } from "@/features/tasks/work-views/model";

type WorkViewLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  view: WorkViewId;
  current: RailCurrent | null;
  children: ReactNode;
};

const isPlainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

export function WorkViewLink({
  view,
  current,
  children,
  onClick,
  onMouseEnter,
  onFocus,
  ...props
}: WorkViewLinkProps) {
  const router = useRouter();
  const target = { to: "/tasks", search: workViewSearch(view) } as const;
  const href = router.buildLocation(target).href;
  const preload = () => {
    router.preloadRoute(target).catch(() => undefined);
  };
  return (
    <a
      {...props}
      href={href}
      {...(current ? ({ "data-status": "active", "aria-current": current } as const) : {})}
      onMouseEnter={(event) => {
        onMouseEnter?.(event);
        preload();
      }}
      onFocus={(event) => {
        onFocus?.(event);
        preload();
      }}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || !isPlainClick(event)) return;
        event.preventDefault();
        void router.navigate(target);
      }}
    >
      {children}
    </a>
  );
}
