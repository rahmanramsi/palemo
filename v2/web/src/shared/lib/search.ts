// Shared search-param schemas (W3: list state lives in the URL, validated with Zod; invalid values
// fall back to defaults instead of throwing). UI page sizes per PLAN §3: 10/25/50; the API accepts
// any `limit` in 1..100, so a hand-edited URL inside that range is kept, anything else → default.
//
// Route search schemas run in the main chunk (validateSearch is not code-split), so they use the
// tree-shakable `zod/mini` build. Full `zod` (Orval schemas, forms) stays in lazily loaded chunks.
import { stripSearchParams } from "@tanstack/react-router";
import { z } from "zod/mini";

/** Page sizes offered in the UI. */
export const pageSizes = [10, 25, 50] as const;
/** Contract bounds of the `limit` query parameter. */
export const minPageSize = 1;
export const maxPageSize = 100;

/** True for an integer `limit` the API accepts (1..100). */
export function isPageSize(value: unknown): value is PageSize {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= minPageSize &&
    value <= maxPageSize
  );
}

export const cursorPagination = {
  cursor: z.catch(z.optional(z.string().check(z.maxLength(512))), undefined),
  limit: z.catch(z._default(z.int().check(z.gte(minPageSize), z.lte(maxPageSize)), 25), 25),
};

/** Optional enum filter; unknown values are dropped. */
export function optionalEnum<const T extends readonly [string, ...string[]]>(values: T) {
  return z.catch(z.optional(z.enum(values)), undefined);
}

/** Optional true/false filter (the router parses `?x=true` as a boolean); anything else is dropped. */
export const optionalBoolean = z.catch(z.optional(z.boolean()), undefined);

/** Bounded, trimmed optional text (free-text search, filter codes). */
export function optionalText(max: number) {
  return z.catch(z.optional(z.string().check(z.trim(), z.maxLength(max))), undefined);
}

/** Free-text search box (trimmed, bounded). */
export const searchQuery = optionalText(200);

export const isoDate = z.catch(z.optional(z.iso.date()), undefined);
export const uuid = z.catch(z.optional(z.uuid()), undefined);
/** Calendar year (contract range 2000–2100); default = current year in the org time zone. */
export const yearParam = z.catch(
  z.optional(z.int().check(z.minimum(2000), z.maximum(2100))),
  undefined,
);
/** ISO 8601 week `YYYY-Www` (e.g. `2026-W50`); default = current week in the org time zone. */
export const isoWeek = z.catch(
  z.optional(z.string().check(z.regex(/^\d{4}-W(?:0[1-9]|[1-4]\d|5[0-3])$/))),
  undefined,
);

/** Default page size (UX §9.2); stripped from the URL by `listSearchMiddlewares`. */
export const defaultPageSize = 25;
/** Any contract-valid page size (1..100); the UI offers `pageSizes`. */
export type PageSize = number;

/**
 * Search schema for a cursor-paginated list: `cursor`, `limit` + the screen's filters.
 *
 *   const searchSchema = listSearchSchema({ q: searchQuery, role: optionalEnum(roles) });
 *   export const Route = createFileRoute("/_app/users")({
 *     validateSearch: searchSchema,
 *     search: { middlewares: listSearchMiddlewares<z.infer<typeof searchSchema>>() },
 *   });
 */
export function listSearchSchema<const T extends Record<string, z.core.SomeType>>(filters: T) {
  return z.object({ ...cursorPagination, ...filters });
}

/** Router search middlewares for list routes: drop the default `limit` from the URL. */
export function listSearchMiddlewares<TSearch extends { limit?: PageSize }>() {
  return [stripSearchParams<TSearch>({ limit: defaultPageSize } as Partial<TSearch>)];
}
