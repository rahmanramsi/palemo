// The one select (UX §8.6 F-2, K-UX16b): Base UI `Select` for a few fixed choices (status, role,
// year, page size) and a client-filtered `Combobox` (`searchable`) for short preloaded lists. Long
// server lists (divisions, teams, templates, project types) use the server-searched pickers in
// src/shared/pickers (`DivisionSelectControl`, `RemoteSelectControl`, F-6). Replaces native <select>, which ESLint bans outside src/components/ui.
// - `SelectControl` / `SearchableSelectControl`: the bare control; spread FormField's `control`.
// - `SelectField`: labelled control for URL list filters (same props as the old NativeSelect).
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
import type { FieldControlProps } from "@/shared/forms/form-field";
import { cn } from "@/shared/lib/utils";
import { useIsMobile } from "@/shared/overlays/use-media-query";
import { ComboboxDrawer } from "@/shared/pickers/combobox-drawer";

export type SelectOption<T extends string = string> = { value: T; label: string };

export type SelectControlProps<T extends string> = Partial<FieldControlProps> & {
  /** Name when there is no visible label. */
  "aria-label"?: string | undefined;
  "aria-labelledby"?: string | undefined;
  /** Options are still loading: a value not in `options` shows "…" instead of "Unknown". */
  loading?: boolean | undefined;
  /** Selected value; `undefined` or "" = none ("all" when `allLabel` is set). */
  value: T | "" | undefined;
  options: readonly SelectOption<T>[];
  onValueChange: (value: T | undefined) => void;
  /** Adds a first "all/none" choice that clears the value. */
  allLabel?: string | undefined;
  /** Shown while nothing is chosen and there is no `allLabel`. */
  placeholder?: string | undefined;
  /** Number choices (year, page size): Manrope with tabular figures. */
  numeric?: boolean | undefined;
  disabled?: boolean | undefined;
  onBlur?: (() => void) | undefined;
  /** Width only (`w-*`, `max-w-*`); the look comes from src/components/ui. */
  className?: string | undefined;
};

/** Text of `value`; a value not in `options` shows "…" while loading, then "Unknown". */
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
          // "All …" is a real choice, not a hint: full-contrast text (muted fails 4.5:1 in dark).
          allLabel !== undefined && "data-placeholder:text-foreground!",
          className,
        )}
      >
        <SelectValue placeholder={allLabel ?? placeholder}>
          {(v: T | null) => (v ? labelOf(v) : (allLabel ?? placeholder))}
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
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Combobox over a fully loaded list, filtered on the client; same props as `SelectControl`. */
export function SearchableSelectControl<T extends string>({
  value,
  options,
  onValueChange,
  allLabel,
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
  // Phones: the shared titled bottom Drawer, like every long combobox (F-14).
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

/**
 * Labelled select for URL list filters (status, kind, role, division, year). `searchable` turns it
 * into a client-filtered Combobox for long lists (divisions).
 */
export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  allLabel,
  numeric = false,
  searchable = false,
  loading,
  className,
  help,
}: {
  label: string;
  /** "?" popover (HelpPopover) after the label, for the rule behind the values (W-5, F-r6-015). */
  help?: ReactNode;
  value: T | undefined;
  options: readonly SelectOption<T>[];
  onChange: (value: T | undefined) => void;
  /** Adds an "all" choice (and a clear button when `searchable`). */
  allLabel?: string;
  numeric?: boolean;
  searchable?: boolean;
  /** Options are still loading (see `SelectControlProps.loading`). */
  loading?: boolean;
  className?: string;
}) {
  const id = useId();
  const Control = searchable ? SearchableSelectControl : SelectControl;
  return (
    <div className={cn("grid content-start gap-1.5", className)}>
      {help ? (
        // The fixed-size "?" overlaps the label line (-my) so the label row keeps its height.
        <div className="flex min-w-0 items-center gap-1">
          <Label htmlFor={id}>{label}</Label>
          <span className="-my-1.5 inline-flex">{help}</span>
        </div>
      ) : (
        <Label htmlFor={id}>{label}</Label>
      )}
      <Control
        id={id}
        value={value}
        options={options}
        onValueChange={onChange}
        allLabel={allLabel}
        numeric={numeric}
        loading={loading}
      />
    </div>
  );
}
