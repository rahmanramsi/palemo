// Project type (F-6, F-075): free text with suggestions from `GET /project-types?q=&limit=` (types of
// visible projects and templates), so near-duplicates ("Event" vs "event ") are avoided while a new
// type can still be typed. Searched on the server while the list is open (debounced 300 ms; React
// Query aborts a superseded request). Suggestions load when `/me.permissions.suggest_project_types`
// allows (the same decision as the endpoint; e.g. staff who may create projects); otherwise the
// field is plain text with no suggestions.
import { useLingui } from "@lingui/react/macro";
import { keepPreviousData } from "@tanstack/react-query";
import { useState } from "react";

import { useListProjectTypes } from "@/api/generated/endpoints/dashboard/dashboard";
import { useSession } from "@/app/session";
import { Autocomplete, AutocompleteItem } from "@/components/ui/autocomplete";
import {
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import type { FieldControlProps } from "@/shared/forms/form-field";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";
import { useIsMobile } from "@/shared/overlays/use-media-query";
import { ComboboxDrawer } from "@/shared/pickers/combobox-drawer";
import { OptionLabel } from "@/shared/pickers/option-label";
import { REMOTE_LIMIT, REMOTE_Q_MAX } from "@/shared/pickers/remote-select";

export function ProjectTypeInput({
  value,
  onValueChange,
  onBlur,
  maxLength,
  className,
  ...control
}: Partial<FieldControlProps> & {
  value: string;
  onValueChange: (value: string) => void;
  onBlur?: () => void;
  maxLength: number;
  className?: string;
}) {
  const { t } = useLingui();
  const { me } = useSession();
  const canSuggest = me?.permissions.suggest_project_types === true;
  const [open, setOpen] = useState(false);
  // Phones: the shared titled bottom Drawer with the search inside (F-14, F-r6-056); the search text
  // is offered as a new type, so typing a new one still works there.
  const drawer = useIsMobile() && canSuggest;
  const [drawerSearch, setDrawerSearch] = useState("");
  const q = useDebouncedValue((drawer ? drawerSearch : value).trim().slice(0, REMOTE_Q_MAX));
  const suggestions = useListProjectTypes(
    { limit: REMOTE_LIMIT, ...(q ? { q } : {}) },
    {
      query: {
        enabled: open && canSuggest,
        placeholderData: keepPreviousData,
        select: (page) => page.items,
      },
    },
  );
  const items = suggestions.data ?? [];
  const typed = value.trim();
  // Free entry stays possible (F-r7-016): typed text that matches no existing type (ignoring case)
  // is offered first as "Use “…”", so the list shows both choices: reuse a type or keep the new one.
  const offerTyped =
    canSuggest && typed !== "" && !items.some((type) => type.toLowerCase() === typed.toLowerCase());
  const desktopItems = offerTyped ? [typed, ...items] : items;
  const emptyText = suggestions.isFetching ? t`Searching…` : t`No project types yet`;

  if (drawer) {
    const draft = drawerSearch.trim().slice(0, maxLength);
    const existing = items.find((type) => type.toLowerCase() === draft.toLowerCase());
    const offerNew = draft !== "" && !existing;
    const drawerItems = offerNew ? [draft, ...items] : items;
    return (
      <ComboboxDrawer<string>
        id={control.id ?? ""}
        name={control.name}
        value={value || null}
        display={value}
        onValueChange={(next) => onValueChange(next ?? "")}
        search={drawerSearch}
        onSearchChange={setDrawerSearch}
        open={open}
        onOpenChange={setOpen}
        items={drawerItems}
        itemToStringLabel={(type) => type}
        itemToStringValue={(type) => type}
        isItemEqualToValue={(a, b) => a === b}
        list={
          <>
            <ComboboxEmpty className="flex empty:hidden">
              {suggestions.isFetching ? t`Searching…` : draft ? "" : t`No project types yet`}
            </ComboboxEmpty>
            <ComboboxList aria-busy={suggestions.isFetching || undefined}>
              {(type: string) => (
                <ComboboxItem key={type} value={type}>
                  <OptionLabel label={offerNew && type === draft ? t`Use “${draft}”` : type} />
                </ComboboxItem>
              )}
            </ComboboxList>
          </>
        }
        searchPlaceholder={t`Search or type a new type`}
        fallbackTitle={t`Project type`}
        triggerLabel={t`Show project types`}
        clearText={control.required ? undefined : t`Clear selection`}
        disabled={false}
        placeholder=""
        maxLength={maxLength}
        onBlur={onBlur}
        aria-describedby={control["aria-describedby"]}
        aria-invalid={control["aria-invalid"]}
        aria-required={control.required || undefined}
        className={className}
      />
    );
  }

  return (
    <Autocomplete
      items={desktopItems}
      filter={null}
      value={value}
      onValueChange={(next) => onValueChange(next)}
      open={open && canSuggest}
      onOpenChange={setOpen}
      openOnInputClick
    >
      <ComboboxInput
        {...control}
        autoComplete="off"
        maxLength={maxLength}
        // The chevron shows that suggestions exist (F-r5-023); without them it is plain text.
        showTrigger={canSuggest}
        triggerLabel={t`Show project types`}
        onBlur={() => {
          // Reuse an existing type's spelling when only the case or spacing differs.
          const match = items.find((type) => type.toLowerCase() === typed.toLowerCase());
          if (match && match !== value) onValueChange(match);
          onBlur?.();
        }}
        className={className}
      />
      <ComboboxContent>
        <ComboboxEmpty>{emptyText}</ComboboxEmpty>
        <ComboboxList aria-busy={suggestions.isFetching || undefined}>
          {(type: string) => (
            <AutocompleteItem key={type} value={type}>
              <OptionLabel label={offerTyped && type === typed ? t`Use “${typed}”` : type} />
            </AutocompleteItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Autocomplete>
  );
}
