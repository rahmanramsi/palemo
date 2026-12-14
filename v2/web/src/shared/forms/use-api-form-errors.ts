// Server errors for a form (UX §8.4): 422 `errors[]` go onto the matching fields (by request field
// name), unknown fields and every other problem go to the form-level alert, and focus moves to the
// first invalid field.
import { useStore, type AnyFieldMeta, type AnyFormApi } from "@tanstack/react-form";
import { useRef, useState } from "react";

import { isApiError, isPreconditionRequiredError, type ApiFieldError } from "@/api/client";
import { reportError } from "@/app/error-reporter";
import type { ServerFieldError } from "@/shared/forms/field-errors";

/** Focus the first control marked `aria-invalid` inside `root` (after React has rendered it). */
export function focusFirstInvalidField(root: HTMLElement | null): void {
  requestAnimationFrame(() => {
    const el = root?.querySelector<HTMLElement>('[aria-invalid="true"]');
    el?.focus();
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
  });
}

/**
 * Form field for an API `errors[].field`. Nested/indexed paths are normalized to TanStack Form
 * names (`items.0.weight` → `items[0].weight`); when the exact path isn't a form field, the nearest
 * ancestor that is wins (`shares[2].id` → `shares[2]` → `shares`, e.g. a picker holding the whole
 * list). `fieldMap` renames are applied to the full path first, then to each ancestor.
 */
export function resolveFormFieldName(
  field: string,
  known: ReadonlySet<string>,
  fieldMap?: Record<string, string>,
): string | undefined {
  let path = field.replace(/\.(\d+)(?=\.|$)/g, "[$1]");
  while (path) {
    const name = fieldMap?.[path] ?? path;
    if (known.has(name)) return name;
    const cut = Math.max(path.lastIndexOf("."), path.lastIndexOf("["));
    path = cut > 0 ? path.slice(0, cut) : "";
  }
  return undefined;
}

function setServerError(form: AnyFormApi, name: string, error: ServerFieldError | undefined) {
  form.setFieldMeta(name, (prev) => ({
    ...prev,
    errorMap: { ...prev.errorMap, onServer: error },
    // "field" source: form-level validators never overwrite or clear it; the change listener does.
    errorSourceMap: { ...prev.errorSourceMap, onServer: "field" },
  }));
}

/**
 * Form-level `listeners` that clear a field's server error as soon as the user edits that field.
 * Spread into useForm options: `useForm({ ...apiFormOptions, defaultValues, ... })`. If you need
 * your own `listeners.onChange`, call `clearServerFieldError(fieldApi)` from it.
 */
export const apiFormOptions = {
  listeners: {
    onChange: ({
      fieldApi,
    }: {
      fieldApi: { form: AnyFormApi; name: string; state: { meta: AnyFieldMeta } };
    }) => clearServerFieldError(fieldApi),
  },
};

export function clearServerFieldError(fieldApi: {
  form: AnyFormApi;
  name: string;
  state: { meta: AnyFieldMeta };
}): void {
  if (fieldApi.state.meta.errorMap.onServer === undefined) return;
  setServerError(fieldApi.form, fieldApi.name, undefined);
}

export type ApiFormErrors = {
  /** Pass to `<ApiForm formRef>` so focus can move to the first invalid field. */
  formRef: React.RefObject<HTMLFormElement | null>;
  /** Error for the form-level alert (non-422, or 422 with fields the form does not have). */
  error: unknown;
  /** 422 field errors that match no field in the form. */
  unmappedFieldErrors: readonly ApiFieldError[];
  /**
   * Call from `onSubmit`'s catch. `fieldMap` renames API field names to form field names when they
   * differ (prefer naming form fields exactly like the request body, then no map is needed).
   * Indexed paths (`shares[2].id`, `items.0.weight`) land on the field or its nearest ancestor.
   */
  handleError: (form: AnyFormApi, error: unknown, fieldMap?: Record<string, string>) => void;
  /** Call at the start of each submit and after "Load latest version". */
  clear: () => void;
  /** For `onSubmitInvalid`: focus the first field with a client-side error. */
  focusFirstInvalid: () => void;
  /**
   * The form's `submissionAttempts` when `handleError` last ran. `onSubmit` catches its errors, so
   * TanStack Form marks a failed save as `isSubmitSuccessful`; use `useUnsavedChanges`, which
   * reads this, instead of `isDirty && !isSubmitSuccessful` (F-r3-024).
   */
  failedAttempt: number | null;
};

export function useApiFormErrors(): ApiFormErrors {
  const formRef = useRef<HTMLFormElement | null>(null);
  const [error, setError] = useState<unknown>(undefined);
  const [unmapped, setUnmapped] = useState<readonly ApiFieldError[]>([]);
  const [failedAttempt, setFailedAttempt] = useState<number | null>(null);

  const handleError: ApiFormErrors["handleError"] = (form, err, fieldMap) => {
    setFailedAttempt(form.state.submissionAttempts);
    if (isPreconditionRequiredError(err)) reportError(err); // 428: a client bug, never the user's.
    if (isApiError(err) && err.status === 422 && err.errors.length > 0) {
      const known = new Set(Object.keys(form.fieldInfo));
      const rest: ApiFieldError[] = [];
      for (const fe of err.errors) {
        const name = resolveFormFieldName(fe.field, known, fieldMap);
        if (name) setServerError(form, name, { apiCode: fe.code });
        else rest.push(fe);
      }
      setUnmapped(rest);
      setError(rest.length > 0 ? err : undefined);
      focusFirstInvalidField(formRef.current);
      return;
    }
    setUnmapped([]);
    setError(err);
  };

  return {
    formRef,
    error,
    unmappedFieldErrors: unmapped,
    handleError,
    clear: () => {
      setError(undefined);
      setUnmapped([]);
    },
    focusFirstInvalid: () => focusFirstInvalidField(formRef.current),
    failedAttempt,
  };
}

/**
 * Unsaved changes for the "Discard changes?" guard (§8.5): a field was changed, the values differ
 * from the defaults (deep compare: a value typed and removed again, or a control that re-sets the
 * same value, is not a change, F-r3-025) and the last save did not succeed. A save that failed
 * (422, 412, network) keeps the input marked as changed, so Escape or Back still asks (F-r3-024).
 */
export function useUnsavedChanges(form: AnyFormApi, errors: ApiFormErrors): boolean {
  const failedAttempt = errors.failedAttempt;
  return useStore(
    form.store,
    (s) =>
      s.isDirty &&
      !s.isDefaultValue &&
      !(s.isSubmitSuccessful && s.submissionAttempts !== failedAttempt),
  );
}
