import { useLingui } from "@lingui/react/macro";
import { useId, useState, type ReactNode } from "react";

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ALL_CHOICE_INPUT_CLASS } from "@/shared/forms/all-choice";
import { useFilterLabelsHidden } from "@/shared/forms/filter-labels";
import type { FieldControlProps } from "@/shared/forms/form-field";
import { cn } from "@/shared/lib/utils";
import { useIsMobile } from "@/shared/overlays/use-media-query";
import { ComboboxDrawer } from "@/shared/pickers/combobox-drawer";

export type SelectOption<T extends string = string> = {
  value: T;
  label: string;
  mark?: ReactNode;
};

export type SelectControlProps<T extends string> = Partial<FieldControlProps> & {
  "aria-label"?: string | undefined;
  "aria-labelledby"?: string | undefined;
  loading?: boolean | undefined;
  value: T | "" | undefined;
  options: readonly SelectOption<T>[];
  onValueChange: (value: T | undefined) => void;
  allLabel?: string | undefined;
  inlineLabel?: string | undefined;
  placeholder?: string | undefined;
  numeric?: boolean | undefined;
  disabled?: boolean | undefined;
  onBlur?: (() => void) | undefined;
  className?: string | undefined;
};

function useLabelOf<T extends string>(options: readonly SelectOption<T>[], loading: boolean) {
  const { t } = useLingui();
  return (value: string) =>
    options.find((o) => o.value === value)?.label ?? (loading ? "…" : t`Unknown`);
}

export function SelectControl<T extends string>({
  value,
  options,
  onValueChange,
  allLabel,
  inlineLabel,
  placeholder,
  numeric = false,
  disabled,
  onBlur,
  className,
  name,
  required,
  loading = false,
  ...control
}: SelectControlProps<T>) {
  const labelOf = useLabelOf(options, loading);
  const selected = value || null;
  return (
    <Select<T | null>
      {...(name ? { name } : {})}
      required={required ?? false}
      disabled={disabled ?? false}
      value={selected}
      onValueChange={(next) => onValueChange((next || undefined) as T | undefined)}
    >
      <SelectTrigger
        {...control}
        onBlur={onBlur}
        className={cn(
          "w-full",
          numeric && "font-numeric tabular-nums",
          allLabel !== undefined &&
            inlineLabel === undefined &&
            "data-placeholder:text-foreground!",
          className,
        )}
      >
        <SelectValue placeholder={inlineLabel ?? allLabel ?? placeholder}>
          {(v: T | null) => {
            if (!v) return inlineLabel ?? allLabel ?? placeholder;
            const text = inlineLabel ? `${inlineLabel}: ${labelOf(v)}` : labelOf(v);
            return inlineLabel ? (
              <span className="truncate" title={text}>
                {text}
              </span>
            ) : (
              <>
                {options.find((o) => o.value === v)?.mark}
                {text}
              </>
            );
          }}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {allLabel !== undefined ? <SelectItem value={null}>{allLabel}</SelectItem> : null}
        {options.map((o) => (
          <SelectItem
            key={o.value}
            value={o.value}
            className={cn(numeric && "font-numeric tabular-nums")}
          >
            {o.mark}
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function SearchableSelectControl<T extends string>({
  value,
  options,
  onValueChange,
  allLabel,
  inlineLabel: _inlineLabel,
  placeholder,
  numeric = false,
  disabled,
  onBlur,
  className,
  name,
  required,
  id,
  loading = false,
  ...aria
}: SelectControlProps<T>) {
  const { t } = useLingui();
  const labelOf = useLabelOf(options, loading);
  const selected = value ? { value, label: labelOf(value) } : null;
  const drawer = useIsMobile();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const common = {
    itemToStringLabel: (o: SelectOption<T>) => o.label,
    itemToStringValue: (o: SelectOption<T>) => o.value,
    isItemEqualToValue: (a: SelectOption<T>, b: SelectOption<T>) => a.value === b.value,
  };
  const list = (
    <>
      <ComboboxEmpty className={drawer ? "flex empty:hidden" : undefined}>
        {t`No matches`}
      </ComboboxEmpty>
      <ComboboxList>
        {(o: SelectOption<T>) => (
          <ComboboxItem key={o.value} value={o}>
            {o.mark}
            <span
              className={cn(
                "min-w-0 [overflow-wrap:anywhere]",
                numeric && "font-numeric tabular-nums",
              )}
            >
              {o.label}
            </span>
          </ComboboxItem>
        )}
      </ComboboxList>
    </>
  );
  if (drawer) {
    return (
      <ComboboxDrawer<SelectOption<T>>
        id={id ?? ""}
        name={name}
        value={selected}
        display={selected?.label ?? ""}
        onValueChange={(next) => onValueChange(next?.value)}
        search={search}
        onSearchChange={setSearch}
        open={open}
        onOpenChange={setOpen}
        items={options}
        {...common}
        clientFilter
        list={list}
        fallbackTitle={allLabel ?? placeholder ?? t`Search`}
        clearText={allLabel ?? (required ? undefined : t`Clear selection`)}
        disabled={disabled ?? false}
        placeholder={allLabel ?? placeholder ?? ""}
        maxLength={100}
        onBlur={onBlur}
        aria-label={aria["aria-label"]}
        aria-labelledby={aria["aria-labelledby"]}
        aria-describedby={aria["aria-describedby"]}
        aria-invalid={aria["aria-invalid"]}
        aria-required={required || undefined}
        className={cn(
          "w-full",
          numeric && "font-numeric tabular-nums",
          allLabel !== undefined && ALL_CHOICE_INPUT_CLASS,
          className,
        )}
      />
    );
  }
  return (
    <Combobox
      items={options as SelectOption<T>[]}
      value={selected}
      onValueChange={(next: SelectOption<T> | null) => onValueChange(next?.value)}
      {...common}
      disabled={disabled ?? false}
      {...(name ? { name } : {})}
    >
      <ComboboxInput
        id={id}
        aria-label={aria["aria-label"]}
        aria-labelledby={aria["aria-labelledby"]}
        aria-describedby={aria["aria-describedby"]}
        aria-invalid={aria["aria-invalid"]}
        aria-required={required || undefined}
        placeholder={allLabel ?? placeholder ?? t`Search`}
        autoComplete="off"
        disabled={disabled ?? false}
        onBlur={onBlur}
        showClear={allLabel !== undefined && selected !== null}
        triggerLabel={t`Show options`}
        clearLabel={t`Clear selection`}
        className={cn(
          "w-full",
          numeric && "font-numeric tabular-nums",
          allLabel !== undefined && ALL_CHOICE_INPUT_CLASS,
          className,
        )}
      />
      <ComboboxContent>{list}</ComboboxContent>
    </Combobox>
  );
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  allLabel,
  inlineLabel,
  numeric = false,
  searchable = false,
  loading,
  className,
  help,
}: {
  label: string;
  help?: ReactNode;
  value: T | undefined;
  options: readonly SelectOption<T>[];
  onChange: (value: T | undefined) => void;
  allLabel?: string;
  inlineLabel?: string;
  numeric?: boolean;
  searchable?: boolean;
  loading?: boolean;
  className?: string;
}) {
  const id = useId();
  const labelHidden = useFilterLabelsHidden();
  const Control = searchable ? SearchableSelectControl : SelectControl;
  const control = (
    <Control
      id={id}
      value={value}
      options={options}
      onValueChange={onChange}
      allLabel={allLabel}
      inlineLabel={inlineLabel}
      numeric={numeric}
      loading={loading}
    />
  );
  if (labelHidden) {
    return (
      <div className={cn("grid content-start", className)}>
        <Label htmlFor={id} className="sr-only">
          {label}
        </Label>
        {help ? (
          <div className="flex min-w-0 items-center gap-1">
            <div className="min-w-0 flex-1">{control}</div>
            <span className="inline-flex">{help}</span>
          </div>
        ) : (
          control
        )}
      </div>
    );
  }
  return (
    <div className={cn("grid content-start gap-1.5", className)}>
      {help ? (
        <div className="flex min-w-0 items-center gap-1">
          <Label htmlFor={id}>{label}</Label>
          <span className="-my-1.5 inline-flex">{help}</span>
        </div>
      ) : (
        <Label htmlFor={id}>{label}</Label>
      )}
      {control}
    </div>
  );
}
