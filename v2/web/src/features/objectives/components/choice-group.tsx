// Radio group for 2–3 options with a description each (UX §8.2: direction and actual source use a
// RadioGroup). Native radios in a labelled radiogroup: keyboard arrows, form semantics and screen readers work
// without extra code. Rules behind the options go in `help` ("?" after the legend, W-5), not as
// helper lines under every option (F-r6-017).
import { useId, type ReactNode } from "react";

import { RequiredMark } from "@/shared/forms/required";
import { cn } from "@/shared/lib/utils";

export function ChoiceGroup<T extends string>({
  legend,
  name,
  value,
  options,
  onChange,
  required = false,
  description,
  help,
}: {
  legend: string;
  /** HelpPopover after the legend (outside it, so it is not part of the group's name). */
  help?: ReactNode;
  name: string;
  value: T;
  options: readonly { value: T; label: string; description?: string }[];
  onChange: (value: T) => void;
  required?: boolean;
  description?: string;
}) {
  const id = useId();
  return (
    <div
      role="radiogroup"
      aria-labelledby={`${id}-legend`}
      aria-required={required || undefined}
      className="grid gap-2"
      aria-describedby={description ? `${id}-description` : undefined}
    >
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
      {description ? (
        <p id={`${id}-description`} className="text-sm text-muted-foreground">
          {description}
        </p>
      ) : null}
      <div className="grid gap-2">
        {options.map((o) => {
          const optionId = `${id}-${o.value}`;
          const checked = o.value === value;
          return (
            <label
              key={o.value}
              htmlFor={optionId}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
                checked ? "border-primary bg-accent" : "border-input",
              )}
            >
              <input
                id={optionId}
                type="radio"
                name={name}
                value={o.value}
                checked={checked}
                required={required}
                onChange={() => onChange(o.value)}
                aria-describedby={o.description ? `${optionId}-description` : undefined}
                className="mt-0.5 size-4 shrink-0 accent-primary outline-none"
              />
              <span className="grid gap-0.5">
                <span className="text-sm font-medium">{o.label}</span>
                {o.description ? (
                  <span id={`${optionId}-description`} className="text-sm text-muted-foreground">
                    {o.description}
                  </span>
                ) : null}
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
