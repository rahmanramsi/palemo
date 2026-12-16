import { useStore, type AnyFieldApi } from "@tanstack/react-form";
import { useId, type ReactNode } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { HelpPopover } from "@/shared/display/help-popover";

export function CheckboxField({
  field,
  label,
  help,
  disabled,
  checked,
}: {
  field: AnyFieldApi;
  label: string;
  help?: ReactNode;
  disabled?: boolean | undefined;
  checked?: boolean | undefined;
}) {
  const id = useId();
  const value = useStore(field.store, (s) => s.value === true);
  return (
    <div className="flex items-center gap-2" data-disabled={disabled || undefined}>
      <Checkbox
        id={id}
        name={field.name}
        checked={checked ?? value}
        disabled={disabled ?? false}
        onCheckedChange={(next) => field.handleChange(next)}
      />
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
      {help ? <HelpPopover label={label}>{help}</HelpPopover> : null}
    </div>
  );
}
