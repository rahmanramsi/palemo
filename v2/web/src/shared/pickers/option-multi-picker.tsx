// Multi-select combobox with chips: over a small, fully loaded list (type-to-filter on the client),
// or searched on the server (`search`: the caller runs its query with `search.input` while
// `search.open`, F-6). For people use PeoplePicker. Use inside `FormField` (pass the render
// function's `control` props); the value is the list of selected ids (the request shape).
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useState } from "react";

import { problemMessage } from "@/api/problem-messages";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import type { FieldControlProps } from "@/shared/forms/form-field";
import { useIsMobile } from "@/shared/overlays/use-media-query";
import { ChipsDrawer } from "@/shared/pickers/chips-drawer";
import { OptionLabel } from "@/shared/pickers/option-label";

export type PickerOption = { id: string; name: string; /** Muted secondary text. */ hint?: string };

/** Server search state (controlled input and open state; `filter={null}`). */
export type MultiPickerSearch = {
  input: string;
  setInput: (text: string) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
};

export function OptionMultiPicker({
  options,
  value,
  onValueChange,
  control,
  onBlur,
  disabled = false,
  isLoading = false,
  error,
  placeholder,
  emptyText,
  search,
  labels,
}: {
  options: readonly PickerOption[];
  value: readonly string[];
  onValueChange: (ids: string[]) => void;
  control?: Partial<FieldControlProps>;
  onBlur?: () => void;
  disabled?: boolean;
  isLoading?: boolean;
  /** Error of the query that loads `options`; shown in the list. */
  error?: unknown;
  placeholder?: string;
  emptyText?: string;
  /** Server-searched list: `options` are the current results. */
  search?: MultiPickerSearch | undefined;
  /** Names of selected ids that may not be in `options` (e.g. a labels lookup). */
  labels?: ReadonlyMap<string, string> | undefined;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const anchor = useComboboxAnchor();
  // Phones: a titled bottom Drawer with the search inside (F-14). Client-filtered lists keep their
  // open/search state here; server-searched ones use the caller's (it runs the query).
  const drawer = useIsMobile();
  const [localOpen, setLocalOpen] = useState(false);
  const [localInput, setLocalInput] = useState("");
  const byId = new Map(options.map((o) => [o.id, o]));
  // Picked options keep their names when a later search no longer returns them.
  const [picked, setPicked] = useState<ReadonlyMap<string, PickerOption>>(new Map());
  // Ids not (yet) in `options` keep a chip so they can still be removed.
  const selected = value.map(
    (id) => byId.get(id) ?? picked.get(id) ?? { id, name: labels?.get(id) ?? "…" },
  );

  const empty = error
    ? i18n._(problemMessage(error))
    : isLoading
      ? t`Loading…`
      : (emptyText ?? t`No matches`);

  const toIds = (next: PickerOption[]) => {
    setPicked(new Map(next.map((o) => [o.id, o])));
    onValueChange(next.map((o) => o.id));
  };
  const list = (
    <>
      <ComboboxEmpty className={drawer ? "flex empty:hidden" : undefined}>{empty}</ComboboxEmpty>
      <ComboboxList aria-busy={isLoading || undefined}>
        {(o: PickerOption) => (
          <ComboboxItem key={o.id} value={o}>
            <OptionLabel label={o.name} detail={o.hint} />
          </ComboboxItem>
        )}
      </ComboboxList>
    </>
  );

  if (drawer) {
    return (
      <ChipsDrawer<PickerOption>
        id={control?.id}
        name={control?.name}
        value={selected}
        onValueChange={toIds}
        items={options}
        itemToStringLabel={(o) => o.name}
        itemToStringValue={(o) => o.id}
        isItemEqualToValue={(a, b) => a.id === b.id}
        renderChip={(o) => <span className="max-w-[20ch] truncate">{o.name}</span>}
        removeLabel={(o) => {
          const name = o.name;
          return t`Remove ${name}`;
        }}
        search={search ? search.input : localInput}
        onSearchChange={search ? search.setInput : setLocalInput}
        clientFilter={!search}
        open={search ? search.open : localOpen}
        onOpenChange={search ? search.setOpen : setLocalOpen}
        list={list}
        fallbackTitle={placeholder ?? t`Search`}
        disabled={disabled}
        placeholder={placeholder ?? t`Search`}
        onBlur={onBlur}
        aria-describedby={control?.["aria-describedby"]}
        aria-invalid={control?.["aria-invalid"]}
        aria-required={control?.required || undefined}
      />
    );
  }

  return (
    <Combobox
      multiple
      items={options as PickerOption[]}
      value={selected}
      onValueChange={toIds}
      {...(search
        ? {
            filter: null,
            inputValue: search.input,
            onInputValueChange: search.setInput,
            open: search.open,
            onOpenChange: search.setOpen,
          }
        : {})}
      itemToStringLabel={(o: PickerOption) => o.name}
      itemToStringValue={(o: PickerOption) => o.id}
      isItemEqualToValue={(a: PickerOption, b: PickerOption) => a.id === b.id}
      disabled={disabled}
      {...(control?.name ? { name: control.name } : {})}
    >
      <ComboboxChips ref={anchor}>
        <ComboboxValue>
          {(items: PickerOption[]) =>
            items.map((o) => {
              const name = o.name;
              return (
                <ComboboxChip key={o.id} removeLabel={t`Remove ${name}`}>
                  <span className="max-w-[20ch] truncate">{name}</span>
                </ComboboxChip>
              );
            })
          }
        </ComboboxValue>
        <ComboboxChipsInput
          id={control?.id}
          aria-describedby={control?.["aria-describedby"]}
          aria-invalid={control?.["aria-invalid"]}
          aria-required={control?.required || undefined}
          placeholder={placeholder ?? t`Search`}
          autoComplete="off"
          onBlur={onBlur}
          className="bg-transparent"
        />
      </ComboboxChips>
      <ComboboxContent anchor={anchor}>{list}</ComboboxContent>
    </Combobox>
  );
}

export default OptionMultiPicker;
