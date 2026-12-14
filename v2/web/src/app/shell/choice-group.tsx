import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { useId, type ReactNode } from "react";

interface Choice<T extends string> {
  value: T;
  label: ReactNode;
  lang?: string;
}

/** Full-width radio list for sheets (44px rows). Arrow keys move between options. */
export function ChoiceGroup<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: ReactNode;
  value: T;
  options: readonly Choice<T>[];
  onChange: (value: T) => void;
}) {
  const labelId = useId();
  return (
    <div className="grid gap-1.5">
      <p id={labelId} className="px-3 text-xs font-semibold text-muted-foreground">
        {label}
      </p>
      <RadioGroup
        aria-labelledby={labelId}
        value={value}
        onValueChange={(next) => onChange(next as T)}
        className="grid gap-0.5"
      >
        {options.map((option) => (
          <label
            key={option.value}
            lang={option.lang}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm has-data-checked:bg-accent has-data-checked:font-semibold has-data-checked:text-accent-foreground"
          >
            <Radio.Root
              value={option.value}
              className="grid size-5 shrink-0 place-items-center rounded-full border border-input bg-card data-checked:border-tone-text"
            >
              <Radio.Indicator className="size-2.5 rounded-full bg-tone-text" />
            </Radio.Root>
            {option.label}
          </label>
        ))}
      </RadioGroup>
    </div>
  );
}
