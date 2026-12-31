import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useState, type ReactNode } from "react";

import { problemMessage } from "@/api/problem-messages";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import type { FieldControlProps } from "@/shared/forms/form-field";
import { ALL_CHOICE_INPUT_CLASS } from "@/shared/forms/all-choice";
import { cn } from "@/shared/lib/utils";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";
import { useIsMobile } from "@/shared/overlays/use-media-query";
import { ComboboxDrawer } from "@/shared/pickers/combobox-drawer";
import { OptionLabel } from "@/shared/pickers/option-label";

export const REMOTE_Q_MAX = 100;
export const REMOTE_LIMIT = 20;

export type RemoteOption = {
  value: string;
  label: string;
  mark?: ReactNode;
  detail?: string | undefined;
};

export type RemoteSearch = {
  q: string;
  open: boolean;
  setOpen: (open: boolean) => void;
  input: string;
  setInput: (text: string) => void;
  drawer: boolean;
  drawerSearch: string;
  setDrawerSearch: (text: string) => void;
  selectedLabel: string;
  remember: (option: RemoteOption | null) => void;
};

export function useRemoteSearch(value: string | undefined, knownLabel: string | undefined) {
  const [picked, setPicked] = useState<RemoteOption | null>(null);
  const selectedLabel = !value ? "" : picked?.value === value ? picked.label : (knownLabel ?? "");
  const [input, setInput] = useState(selectedLabel);
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(selectedLabel);
  if (selectedLabel !== shown) {
    setShown(selectedLabel);
    setInput(selectedLabel);
  }
  const drawer = useIsMobile();
  const [drawerSearch, setDrawerSearch] = useState("");
  const typed = drawer ? drawerSearch.trim() : input.trim() === selectedLabel ? "" : input.trim();
  const q = useDebouncedValue(typed.slice(0, REMOTE_Q_MAX));
  return {
    q,
    open,
    setOpen,
    input,
    setInput,
    drawer,
    drawerSearch,
    setDrawerSearch,
    selectedLabel,
    remember: setPicked,
  } satisfies RemoteSearch;
}

export type RemoteSelectControlProps = Partial<FieldControlProps> & {
  search: RemoteSearch;
  options: readonly RemoteOption[] | undefined;
  isFetching: boolean;
  error: unknown;
  value: string | undefined;
  onValueChange: (value: string | undefined) => void;
  allLabel?: string | undefined;
  inlineLabel?: string | undefined;
  placeholder?: string | undefined;
  noneText: string;
  triggerLabel: string;
  fallbackTitle: string;
  "aria-label"?: string | undefined;
  "aria-labelledby"?: string | undefined;
  disabled?: boolean | undefined;
  onBlur?: (() => void) | undefined;
  className?: string | undefined;
};

export function RemoteSelectControl({
  search,
  options,
  isFetching,
  error,
  value,
  onValueChange,
  allLabel,
  inlineLabel,
  placeholder,
  noneText,
  triggerLabel,
  fallbackTitle,
  disabled = false,
  onBlur,
  className,
  name,
  required,
  id,
  ...aria
}: RemoteSelectControlProps) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const selected: RemoteOption | null = value
    ? { value, label: search.selectedLabel || (isFetching ? "…" : t`Unknown`) }
    : null;
  const found = options ?? [];
  const items =
    selected && !search.q && !found.some((o) => o.value === selected.value)
      ? [selected, ...found]
      : found;

  const emptyText = error
    ? i18n._(problemMessage(error))
    : isFetching
      ? t`Searching…`
      : search.q
        ? t`No matches`
        : noneText;

  const pick = (next: RemoteOption | null) => {
    search.remember(next);
    onValueChange(next?.value);
  };

  const common = {
    itemToStringLabel: (o: RemoteOption) => o.label,
    itemToStringValue: (o: RemoteOption) => o.value,
    isItemEqualToValue: (a: RemoteOption, b: RemoteOption) => a.value === b.value,
  };
  const ariaInvalid = aria["aria-invalid"];
  const ariaRequired = required || undefined;
  const shownPlaceholder = inlineLabel ?? allLabel ?? placeholder ?? t`Search`;
  const allChoice = allLabel !== undefined && inlineLabel === undefined;

  const list = (
    <>
      <ComboboxEmpty className={search.drawer ? "flex empty:hidden" : undefined}>
        {emptyText}
      </ComboboxEmpty>
      <ComboboxList aria-busy={isFetching || undefined}>
        {(o: RemoteOption) => (
          <ComboboxItem key={o.value} value={o}>
            {o.mark}
            <OptionLabel label={o.label} detail={o.detail} />
          </ComboboxItem>
        )}
      </ComboboxList>
    </>
  );

  if (search.drawer) {
    return (
      <ComboboxDrawer<RemoteOption>
        id={id ?? ""}
        name={name}
        value={selected}
        display={selected?.label ?? ""}
        onValueChange={pick}
        search={search.drawerSearch}
        onSearchChange={search.setDrawerSearch}
        open={search.open}
        onOpenChange={search.setOpen}
        items={items}
        {...common}
        list={list}
        fallbackTitle={fallbackTitle}
        triggerLabel={triggerLabel}
        clearText={allLabel ?? t`Clear selection`}
        disabled={disabled}
        placeholder={shownPlaceholder}
        maxLength={REMOTE_Q_MAX}
        onBlur={onBlur}
        aria-label={aria["aria-label"]}
        aria-labelledby={aria["aria-labelledby"]}
        aria-describedby={aria["aria-describedby"]}
        aria-invalid={ariaInvalid}
        aria-required={ariaRequired}
        className={cn("w-full", allChoice && ALL_CHOICE_INPUT_CLASS, className)}
      />
    );
  }

  return (
    <Combobox
      items={items as RemoteOption[]}
      value={selected}
      onValueChange={pick}
      inputValue={search.input}
      onInputValueChange={search.setInput}
      open={search.open}
      onOpenChange={search.setOpen}
      filter={null}
      {...common}
      disabled={disabled}
      {...(name ? { name } : {})}
    >
      <ComboboxInput
        id={id}
        aria-label={aria["aria-label"]}
        aria-labelledby={aria["aria-labelledby"]}
        aria-describedby={aria["aria-describedby"]}
        aria-invalid={ariaInvalid}
        aria-required={ariaRequired}
        placeholder={shownPlaceholder}
        maxLength={REMOTE_Q_MAX}
        autoComplete="off"
        disabled={disabled}
        onBlur={onBlur}
        onFocus={(e) => e.currentTarget.select()}
        showClear={selected !== null && !disabled && (allLabel !== undefined || !required)}
        triggerLabel={triggerLabel}
        clearLabel={allLabel ?? t`Clear selection`}
        className={cn("w-full", allChoice && ALL_CHOICE_INPUT_CLASS, className)}
      />
      <ComboboxContent>{list}</ComboboxContent>
    </Combobox>
  );
}
