import { useRouter, useRouterState, type LinkOptions } from "@tanstack/react-router";
import type { ComponentProps, MouseEvent } from "react";

import { withoutInferredOrigin } from "@/app/navigation-origin";
import type { RailCurrent } from "@/app/shell/shell-model";
import { forgetPreviousNavArea } from "@/app/shell/use-page-title";
import { isPlainClick } from "@/shared/lib/plain-click";

export type ShellLinkTarget = Pick<
  LinkOptions,
  "to" | "params" | "search" | "state" | "resetScroll"
>;

export type ShellLinkProps = Omit<ComponentProps<"a">, "href"> & {
  link: ShellLinkTarget;
  current?: RailCurrent | null;
  fromPage?: boolean;
};

const openedFromPage = <T,>(build: () => T): T => build();

export function ShellLink({
  link,
  current = null,
  fromPage = false,
  onClick,
  onMouseEnter,
  onFocus,
  ...props
}: ShellLinkProps) {
  const router = useRouter();
  const options = link as LinkOptions;
  const withOrigin = fromPage ? openedFromPage : withoutInferredOrigin;
  const href = useRouterState({
    select: () => withOrigin(() => router.buildLocation(options).href),
  });
  const preload = () => {
    withOrigin(() => router.preloadRoute(options)).catch(() => undefined);
  };
  return (
    <a
      {...props}
      href={href}
      {...(current ? { "aria-current": current } : {})}
      onMouseEnter={(event) => {
        onMouseEnter?.(event);
        preload();
      }}
      onFocus={(event) => {
        onFocus?.(event);
        preload();
      }}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(event);
        if (event.defaultPrevented || !isPlainClick(event)) return;
        event.preventDefault();
        if (!fromPage) forgetPreviousNavArea();
        void withOrigin(() => router.navigate(options));
      }}
    />
  );
}
