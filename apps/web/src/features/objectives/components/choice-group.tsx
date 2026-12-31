import { useId, type ReactNode } from "react";

import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { RequiredMark } from "@/shared/forms/required";
import { cn } from "@/shared/lib/utils";

const columnClasses = {
  1: "",
  2: "@md/choices:grid-cols-2",
  3: "@md/choices:grid-cols-3",
} as const;

export function ChoiceGroup<T extends string>({
  legend,
  name,
  value,
  options,
  onChange,
  columns = 1,
  required = false,
  help,
}: {
  legend: string;
  help?: ReactNode;
  name: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  columns?: keyof typeof columnClasses;
  required?: boolean;
}) {
  const id = useId();
  return (
    <div className="@container/choices grid gap-2">
      <div className="mb-1 flex items-center gap-1">
        <span id={`${id}-legend`} className="text-sm font-medium">
          {legend}
          {required ? (
            <>
              {" "}
              <RequiredMark />
            </>
          ) : null}
        </span>
        {help ? <span className="-my-1.5 inline-flex">{help}</span> : null}
      </div>
      <RadioGroup
        aria-labelledby={`${id}-legend`}
        name={name}
        required={required}
        value={value}
        onValueChange={(next) => onChange(next as T)}
        className={columnClasses[columns]}
      >
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              "press flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-lg border bg-raised px-3 py-2 text-sm font-medium has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring pointer-coarse:min-h-11",
              option.value === value ? "border-primary bg-selected" : "border-input",
            )}
          >
            <span className="min-w-0 [overflow-wrap:anywhere]">{option.label}</span>
            <RadioGroupItem value={option.value} className="focus-visible:ring-0" />
          </label>
        ))}
      </RadioGroup>
    </div>
  );
}
