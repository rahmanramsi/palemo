import { useRouter, useRouterState, type LinkProps } from "@tanstack/react-router";
import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from "react";

import type { RailCurrent } from "@/app/shell/shell-model";

export type ShellLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  to: NonNullable<LinkProps["to"]>;
  current: RailCurrent | null;
  children: ReactNode;
};

const isPlainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

export function ShellLink({
  to,
  current,
  children,
  onClick,
  onMouseEnter,
  onFocus,
  ...props
}: ShellLinkProps) {
  const router = useRouter();
  const href = useRouterState({ select: () => router.buildLocation({ to }).href });
  const preload = () => {
    router.preloadRoute({ to }).catch(() => undefined);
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
        void router.navigate({ to });
      }}
    >
      {children}
    </a>
  );
}
