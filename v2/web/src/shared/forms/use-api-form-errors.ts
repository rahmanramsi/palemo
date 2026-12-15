import { useStore, type AnyFieldMeta, type AnyFormApi } from "@tanstack/react-form";
import { useRef, useState } from "react";

import { isApiError, isPreconditionRequiredError, type ApiFieldError } from "@/api/client";
import { reportError as reportClientBug } from "@/app/error-reporter";
import type { ServerFieldError } from "@/shared/forms/field-errors";

export function focusFirstInvalidField(root: HTMLElement | null): void {
  requestAnimationFrame(() => {
    const el = root?.querySelector<HTMLElement>('[aria-invalid="true"]');
    el?.focus();
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
  });
}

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
    errorSourceMap: { ...prev.errorSourceMap, onServer: "field" },
  }));
}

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
  formRef: React.RefObject<HTMLFormElement | null>;
  error: unknown;
  unmappedFieldErrors: readonly ApiFieldError[];
  handleError: (form: AnyFormApi, error: unknown, fieldMap?: Record<string, string>) => void;
  clear: () => void;
  focusFirstInvalid: () => void;
  failedAttempt: number | null;
};

export function useApiFormErrors(): ApiFormErrors {
  const formRef = useRef<HTMLFormElement | null>(null);
  const [error, setError] = useState<unknown>(undefined);
  const [unmapped, setUnmapped] = useState<readonly ApiFieldError[]>([]);
  const [failedAttempt, setFailedAttempt] = useState<number | null>(null);

  const handleError: ApiFormErrors["handleError"] = (form, err, fieldMap) => {
    setFailedAttempt(form.state.submissionAttempts);
    if (isPreconditionRequiredError(err)) reportClientBug(err);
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
