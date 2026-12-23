import { linkOptions, useRouter } from "@tanstack/react-router";
import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from "react";

import type { RailCurrent } from "@/app/shell/shell-model";

type ProjectPanelLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  projectId: string;
  current: RailCurrent | null;
  children: ReactNode;
};

const isPlainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

export function ProjectPanelLink({
  projectId,
  current,
  children,
  onClick,
  onMouseEnter,
  onFocus,
  ...props
}: ProjectPanelLinkProps) {
  const router = useRouter();
  const target = linkOptions({ to: "/projects/$projectId", params: { projectId } });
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
