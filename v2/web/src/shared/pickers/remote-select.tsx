// Single-choice combobox searched on the server (UX §8.6 F-6, F-14) for divisions, teams, project
// templates and project types: `filter={null}`, the typed text is debounced 300 ms and sent as `q`
// with a `limit`, requests run only while the list is open, and React Query aborts a superseded
// request (the generated queries pass its AbortSignal). The chosen item stays in `items` and keeps
// its label even when it is not in the current page. Phones open a Drawer titled with the label.
//
// The caller owns the query: `useRemoteSearch` gives the debounced `q` and `open`, the caller runs
// its list query with them, and passes the result to `RemoteSelectControl` (no hooks as props).
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useState } from "react";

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

/** The contract's `q` is 1–100 characters. */
export const REMOTE_Q_MAX = 100;
/** Suggestions per request (no pagination inside a combobox; narrow with search). */
export const REMOTE_LIMIT = 20;

export type RemoteOption = { value: string; label: string };

export type RemoteSearch = {
  /** Debounced, trimmed search text ("" = none): send it as `q` when not empty. */
  q: string;
  /** The list is open: enable the query only then. */
  open: boolean;
  setOpen: (open: boolean) => void;
  input: string;
  setInput: (text: string) => void;
  drawer: boolean;
  drawerSearch: string;
  setDrawerSearch: (text: string) => void;
  selectedLabel: string;
  /** Remember the label of a picked option (it may not be in the next page). */
  remember: (option: RemoteOption | null) => void;
};

/**
 * Search state of one remote select. `value` is the chosen id; `knownLabel` its name from a lookup
 * (shared labels cache), used until the user picks something in this field.
 */
export function useRemoteSearch(value: string | undefined, knownLabel: string | undefined) {
  const [picked, setPicked] = useState<RemoteOption | null>(null);
  const selectedLabel = !value ? "" : picked?.value === value ? picked.label : (knownLabel ?? "");
  const [input, setInput] = useState(selectedLabel);
  const [open, setOpen] = useState(false);
  // The input text is controlled: a value or label set from outside (URL change, reset, lookup
  // arriving) must update the text too.
  const [shown, setShown] = useState(selectedLabel);
  if (selectedLabel !== shown) {
    setShown(selectedLabel);
    setInput(selectedLabel);
  }
  const drawer = useIsMobile();
  const [drawerSearch, setDrawerSearch] = useState("");
  // The chosen item's label in the input is not a search.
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
  /** Options of the current search (already filtered by the caller, e.g. permission flags). */
  options: readonly RemoteOption[] | undefined;
  isFetching: boolean;
  error: unknown;
  value: string | undefined;
  onValueChange: (value: string | undefined) => void;
  /** Adds a clear button and names the empty choice ("All divisions"). */
  allLabel?: string | undefined;
  placeholder?: string | undefined;
  /** Shown when the search returns nothing and nothing was typed. */
  noneText: string;
  /** Accessible name of the open-list button ("Show divisions"). */
  triggerLabel: string;
  /** Drawer title when the field has no visible label. */
  fallbackTitle: string;
  "aria-label"?: string | undefined;
  "aria-labelledby"?: string | undefined;
  disabled?: boolean | undefined;
  onBlur?: (() => void) | undefined;
  /** Width only (`w-*`, `max-w-*`). */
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
  // Keep the chosen item in `items` (F-6) while the list shows the unfiltered first page.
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
  const shownPlaceholder = allLabel ?? placeholder ?? t`Search`;

  const list = (
    <>
      {/* Inline (Drawer) lists have no popup to mark them empty: hide the slot when it has no text. */}
      <ComboboxEmpty className={search.drawer ? "flex empty:hidden" : undefined}>
        {emptyText}
      </ComboboxEmpty>
      <ComboboxList aria-busy={isFetching || undefined}>
        {(o: RemoteOption) => (
          <ComboboxItem key={o.value} value={o}>
            <OptionLabel label={o.label} />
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
        className={cn("w-full", allLabel !== undefined && ALL_CHOICE_INPUT_CLASS, className)}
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
        // Focus selects the chosen label, so typing replaces it instead of appending (F-6).
        onFocus={(e) => e.currentTarget.select()}
        showClear={selected !== null && !disabled && (allLabel !== undefined || !required)}
        triggerLabel={triggerLabel}
        clearLabel={allLabel ?? t`Clear selection`}
        className={cn("w-full", allLabel !== undefined && ALL_CHOICE_INPUT_CLASS, className)}
      />
      <ComboboxContent>{list}</ComboboxContent>
    </Combobox>
  );
}
