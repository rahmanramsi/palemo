import { useLocation } from "@tanstack/react-router";

export function useLegacySearchParam(key: string): string | undefined {
  return useLocation({
    select: (l) => {
      const value = (l.search as Record<string, unknown>)[key];
      return typeof value === "string" || typeof value === "number" ? String(value) : undefined;
    },
  });
}
