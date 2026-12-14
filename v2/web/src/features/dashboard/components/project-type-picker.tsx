// Project type combobox for the durations filter (J-M4): suggestions from `GET /project-types?q=`
// (distinct types of visible projects and templates), searched on the server with a 300 ms
// debounce, requested only while the list is open. The chosen type is sent exactly as listed
// (`project_type` is an exact, case-sensitive match).
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { keepPreviousData } from "@tanstack/react-query";
import { useId, useState } from "react";

import { useListProjectTypes } from "@/api/generated/endpoints/dashboard/dashboard";
import { problemMessage } from "@/api/problem-messages";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import { ALL_CHOICE_INPUT_CLASS } from "@/shared/forms/all-choice";
import { cn } from "@/shared/lib/utils";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";
import { useIsMobile } from "@/shared/overlays/use-media-query";
import { ComboboxDrawer } from "@/shared/pickers/combobox-drawer";
import { OptionLabel } from "@/shared/pickers/option-label";

/** Contract: `q` and the types are 1–100 characters. */
const Q_MAX = 100;
/** Suggestions per request (no pagination in a combobox; narrow with `q`). */
const SUGGESTION_LIMIT = 20;

export function ProjectTypePicker({
  value,
  onValueChange,
}: {
  value: string | undefined;
  onValueChange: (next: string | undefined) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const id = useId();
  const [input, setInput] = useState(value ?? "");
  const [open, setOpen] = useState(false);
  // Keep the text in sync when the URL changes from outside (Clear filters, Back).
  const [shown, setShown] = useState(value);
  if (value !== shown) {
    setShown(value);
    setInput(value ?? "");
  }
  // Phones: the shared titled bottom Drawer with the search inside (F-14).
  const drawer = useIsMobile();
  const [drawerSearch, setDrawerSearch] = useState("");
  const typed = drawer ? drawerSearch.trim() : input.trim() === value ? "" : input.trim();
  const q = useDebouncedValue(typed.slice(0, Q_MAX));
  const suggestions = useListProjectTypes(
    { limit: SUGGESTION_LIMIT, ...(q ? { q } : {}) },
    { query: { enabled: open, placeholderData: keepPreviousData, select: (page) => page.items } },
  );
  const items = suggestions.data ?? [];
  const emptyText = suggestions.error
    ? i18n._(problemMessage(suggestions.error))
    : suggestions.isFetching
      ? t`Searching…`
      : q
        ? t`No project types match “${q}”`
        : t`No project types yet`;

  const list = (
    <>
      <ComboboxEmpty className={drawer ? "flex empty:hidden" : undefined}>
        {emptyText}
      </ComboboxEmpty>
      <ComboboxList aria-busy={suggestions.isFetching || undefined}>
        {(type: string) => (
          <ComboboxItem key={type} value={type}>
            <OptionLabel label={type} />
          </ComboboxItem>
        )}
      </ComboboxList>
    </>
  );

  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{t`Project type`}</Label>
      {drawer ? (
        <ComboboxDrawer<string>
          id={id}
          name={undefined}
          value={value ?? null}
          display={value ?? ""}
          onValueChange={(next) => onValueChange(next ?? undefined)}
          search={drawerSearch}
          onSearchChange={setDrawerSearch}
          open={open}
          onOpenChange={setOpen}
          items={items}
          itemToStringLabel={(type) => type}
          itemToStringValue={(type) => type}
          isItemEqualToValue={(a, b) => a === b}
          list={list}
          fallbackTitle={t`Project type`}
          triggerLabel={t`Show project types`}
          clearText={t`All types`}
          disabled={false}
          placeholder={t`All types`}
          maxLength={Q_MAX}
          onBlur={undefined}
          aria-describedby={undefined}
          aria-invalid={undefined}
          aria-required={undefined}
          className={cn("w-full", ALL_CHOICE_INPUT_CLASS)}
        />
      ) : (
        <Combobox
          items={items}
          inputValue={input}
          onInputValueChange={setInput}
          open={open}
          onOpenChange={setOpen}
          filter={null}
          value={value ?? null}
          onValueChange={(next: string | null) => onValueChange(next ?? undefined)}
        >
          <ComboboxInput
            id={id}
            placeholder={t`All types`}
            maxLength={Q_MAX}
            autoComplete="off"
            showClear={Boolean(value)}
            triggerLabel={t`Show project types`}
            clearLabel={t`Clear project type`}
            className={cn("w-full", ALL_CHOICE_INPUT_CLASS)}
          />
          <ComboboxContent>{list}</ComboboxContent>
        </Combobox>
      )}
    </div>
  );
}
