import type { AnyFormApi } from "@tanstack/react-form";
import type { ComponentProps, ReactNode, RefObject } from "react";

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
