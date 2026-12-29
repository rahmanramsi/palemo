import { isApiError, type ApiFieldError } from "@/api/client";

export type IndexedFieldErrors = {
  byIndex: ReadonlyMap<number, string>;
  rest: readonly ApiFieldError[];
};

const EMPTY: IndexedFieldErrors = { byIndex: new Map(), rest: [] };

export function indexedFieldErrors(error: unknown, arrayName: string): IndexedFieldErrors {
  if (!isApiError(error) || error.errors.length === 0) return EMPTY;
  const byIndex = new Map<number, string>();
  const rest: ApiFieldError[] = [];
  const prefix = `${arrayName}[`;
  for (const fe of error.errors) {
    const match = fe.field.startsWith(prefix)
      ? /^\[(\d+)\]/u.exec(fe.field.slice(arrayName.length))
      : null;
    if (match) {
      const index = Number(match[1]);
      if (!byIndex.has(index)) byIndex.set(index, fe.code);
    } else rest.push(fe);
  }
  return { byIndex, rest };
}
