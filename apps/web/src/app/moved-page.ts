import { redirect, type LinkProps, type ParsedLocation } from "@tanstack/react-router";

type From = Pick<ParsedLocation, "search" | "hash"> & Partial<Pick<ParsedLocation, "state">>;
type Target = Pick<LinkProps, "to" | "params">;

export function movedPage({ search, hash, state }: From, target: Target) {
  return redirect({
    ...target,
    search,
    ...(hash ? { hash } : {}),
    ...(state ? { state } : {}),
    replace: true,
  } as unknown as Parameters<typeof redirect>[0]);
}
