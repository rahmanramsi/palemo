// 422 field errors on array items for forms that are not TanStack forms (weight editors, people
// sheets). The contract's `errors[].field` grammar: `name ( '.' name | '[' index ']' )*`, e.g.
// `weights[2].weight`, `people[0].user_id`, `user_ids[4]`. TanStack forms get this automatically
// through useApiFormErrors (resolveFormFieldName).
import { isApiError, type ApiFieldError } from "@/api/client";

export type IndexedFieldErrors = {
  /** First error code per array index (`weights[2].weight` → 2 → "out_of_range"). */
  byIndex: ReadonlyMap<number, string>;
  /** Errors not on an item of `arrayName` (show them in FormErrorAlert's unmapped list). */
  rest: readonly ApiFieldError[];
};

const EMPTY: IndexedFieldErrors = { byIndex: new Map(), rest: [] };

/** Splits a 422's field errors into per-item errors of `arrayName` and the rest. */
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
