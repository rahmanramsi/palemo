import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { useLingui } from "@lingui/react";
import { CheckIcon } from "lucide-react";

import type { LabelColor } from "@/api/generated/model/labelColor";
import { labelColorNames, labelColors, labelToneClass } from "@/features/tasks/labels/label-model";
import { cn } from "@/shared/lib/utils";

export function LabelColorSwatches({
  value,
  onChange,
  labelledBy,
  disabled = false,
}: {
  value: LabelColor;
  onChange: (color: LabelColor) => void;
  labelledBy: string;
  disabled?: boolean;
}) {
  const { i18n } = useLingui();
  return (
    <RadioGroup
      aria-labelledby={labelledBy}
      value={value}
      disabled={disabled}
      onValueChange={(next) => onChange(next as LabelColor)}
      className="flex flex-wrap gap-1.5"
    >
      {labelColors.map((color) => {
        const name = i18n._(labelColorNames[color]);
        return (
          <Radio.Root
            key={color}
            value={color}
            aria-label={name}
            title={name}
            className={cn(
              "group grid size-7 place-items-center rounded-full border border-transparent outline-none pointer-coarse:size-11",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              "data-checked:border-foreground data-disabled:opacity-50",
              labelToneClass(color),
            )}
          >
            <span
              aria-hidden="true"
              className="size-3 rounded-full bg-current group-data-checked:hidden"
            />
            <CheckIcon aria-hidden="true" className="hidden size-4 group-data-checked:block" />
          </Radio.Root>
        );
      })}
    </RadioGroup>
  );
}
