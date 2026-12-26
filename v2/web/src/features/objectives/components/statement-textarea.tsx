import { useLayoutEffect, useRef, type ComponentProps } from "react";

import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/shared/lib/utils";

const growsWithContent = typeof CSS !== "undefined" && CSS.supports("field-sizing", "content");

export function StatementTextarea({ ref, className, ...props }: ComponentProps<typeof Textarea>) {
  const own = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const field = own.current;
    if (growsWithContent || !field) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight + field.offsetHeight - field.clientHeight}px`;
  }, [props.value]);
  return (
    <Textarea
      ref={(element) => {
        own.current = element;
        if (typeof ref === "function") ref(element);
        else if (ref) ref.current = element;
      }}
      rows={1}
      autoComplete="off"
      className={cn(
        "min-h-9 resize-none overflow-hidden bg-card pointer-coarse:min-h-11",
        className,
      )}
      {...props}
    />
  );
}
