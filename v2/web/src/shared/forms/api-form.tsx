import type { AnyFormApi } from "@tanstack/react-form";
import type { ComponentProps, ReactNode, RefObject } from "react";

/**
 * `<form noValidate>` wired to TanStack Form: prevents the native submit, runs `form.handleSubmit`,
 * and attaches `formRef` (from useApiFormErrors) for focus management. `noValidate` keeps the HTML `required`
 * attribute for assistive tech while our own messages (UX §8.3) replace the browser bubbles.
 */
export function ApiForm({
  form,
  formRef,
  children,
  ...props
}: Omit<ComponentProps<"form">, "onSubmit" | "noValidate" | "ref"> & {
  form: AnyFormApi;
  formRef: RefObject<HTMLFormElement | null>;
  children: ReactNode;
}) {
  return (
    <form
      {...props}
      ref={formRef}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void form.handleSubmit();
      }}
    >
      {children}
    </form>
  );
}
