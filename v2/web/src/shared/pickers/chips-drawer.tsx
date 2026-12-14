// Phone variant of a multi-select chip combobox (UX §8.6 F-14), the multiple-mode sibling of
// ComboboxDrawer: the field shows the chips (each removable, Backspace removes the last) and a
// read-only box (no keyboard on tap) that opens a bottom Drawer titled with the field's label. The
// search box and the list sit inline in the Drawer; picking toggles an item and keeps the Drawer
// open until "Done". Used by PeoplePicker (multiple), OptionMultiPicker and the knowledge share
// picker.
import { useLingui } from "@lingui/react/macro";
import { useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxInput,
  ComboboxValue,
} from "@/components/ui/combobox";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { labelText } from "@/shared/pickers/label-text";

export type ChipsDrawerProps<T> = {
  id?: string | undefined;
  name?: string | undefined;
  value: readonly T[];
  onValueChange: (next: T[]) => void;
  /** Options of the current search (or the whole short list with `clientFilter`). */
  items: readonly T[];
  itemToStringLabel: (item: T) => string;
  itemToStringValue: (item: T) => string;
  isItemEqualToValue: (a: T, b: T) => boolean;
  /** Chip content (usually the truncated name). */
  renderChip: (item: T) => ReactNode;
  /** Accessible name of a chip's remove button ("Remove Ana"). */
  removeLabel: (item: T) => string;
  /** Search text in the Drawer (the parent runs a server query with it unless `clientFilter`). */
  search: string;
  onSearchChange: (text: string) => void;
  /** Filter `items` by the search text here (short preloaded lists); default: server search. */
  clientFilter?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** `ComboboxEmpty` + `ComboboxList` (shared with the desktop popover). */
  list: ReactNode;
  /** Drawer title when the field has no visible label. */
  fallbackTitle: string;
  placeholder?: string | undefined;
  searchPlaceholder?: string | undefined;
  maxLength?: number | undefined;
  disabled?: boolean | undefined;
  onBlur?: (() => void) | undefined;
  "aria-describedby"?: string | undefined;
  "aria-invalid"?: boolean | undefined;
  "aria-required"?: boolean | undefined;
  className?: string | undefined;
};

export function ChipsDrawer<T>(props: ChipsDrawerProps<T>) {
  const { t } = useLingui();
  const inputRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const { open, onOpenChange, disabled = false } = props;

  const openDrawer = () => {
    if (disabled || open) return;
    setTitle(labelText(inputRef.current) || props.fallbackTitle);
    props.onSearchChange("");
    onOpenChange(true);
  };

  const shared = {
    multiple: true as const,
    items: props.items as T[],
    value: props.value as T[],
    onValueChange: (next: T[]) => props.onValueChange(next),
    itemToStringLabel: props.itemToStringLabel,
    itemToStringValue: props.itemToStringValue,
    isItemEqualToValue: props.isItemEqualToValue,
    disabled,
  };

  return (
    <>
      {/* The field: chips + an opener. Its own list never opens; opening means the Drawer. */}
      <Combobox
        {...shared}
        open={false}
        onOpenChange={(next) => {
          if (next) openDrawer();
        }}
        {...(props.name ? { name: props.name } : {})}
      >
        <ComboboxChips className={props.className}>
          <ComboboxValue>
            {(selected: T[]) =>
              selected.map((item) => (
                <ComboboxChip
                  key={props.itemToStringValue(item)}
                  removeLabel={props.removeLabel(item)}
                >
                  {props.renderChip(item)}
                </ComboboxChip>
              ))
            }
          </ComboboxValue>
          <ComboboxChipsInput
            ref={inputRef}
            id={props.id}
            readOnly
            // A tap opens the Drawer instead of raising the keyboard in place.
            inputMode="none"
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-describedby={props["aria-describedby"]}
            aria-invalid={props["aria-invalid"]}
            aria-required={props["aria-required"]}
            placeholder={props.placeholder}
            autoComplete="off"
            className="cursor-pointer bg-transparent"
            onClick={openDrawer}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
                e.preventDefault();
                openDrawer();
              }
            }}
            onBlur={props.onBlur}
          />
        </ComboboxChips>
      </Combobox>
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent
          finalFocus={inputRef}
          className="pb-[max(1rem,env(safe-area-inset-bottom))] data-[swipe-axis=y]:[--drawer-height:min(32rem,calc(100dvh-6rem))]"
        >
          <DrawerHeader>
            <DrawerTitle>{title}</DrawerTitle>
          </DrawerHeader>
          <div data-base-ui-swipe-ignore="" className="flex min-h-0 flex-1 flex-col gap-2 p-4">
            <Combobox
              {...shared}
              inline
              open={open}
              onOpenChange={(next) => {
                if (!next) onOpenChange(false);
              }}
              inputValue={props.search}
              onInputValueChange={props.onSearchChange}
              {...(props.clientFilter ? {} : { filter: null })}
            >
              <ComboboxInput
                aria-label={title}
                placeholder={props.searchPlaceholder ?? t`Search`}
                maxLength={props.maxLength}
                autoComplete="off"
                enterKeyHint="search"
                showTrigger={false}
                className="w-full shrink-0"
              />
              <div className="min-h-0 flex-1 overflow-y-auto">{props.list}</div>
            </Combobox>
            <Button type="button" className="shrink-0" onClick={() => onOpenChange(false)}>
              {t`Done`}
            </Button>
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}

export default ChipsDrawer;
