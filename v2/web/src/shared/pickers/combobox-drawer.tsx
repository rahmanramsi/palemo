// Phone variant of a single-choice combobox (UX §8.6 F-14): the field is a read-only box (no
// keyboard on tap) that opens a bottom Drawer titled with the field's label; search and the list sit
// inline in the Drawer, so a long list is never a small popover. Picking an item closes it. Used by
// every long single combobox: PeoplePicker, RemoteSelectControl (divisions, teams, templates),
// SearchableSelectControl, project type and the organization time zone. Server-searched lists keep
// `filter={null}`; preloaded lists pass `clientFilter` (Base UI filters on `itemToStringLabel`).
import { useLingui } from "@lingui/react/macro";
import { ChevronDownIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Combobox, ComboboxInput } from "@/components/ui/combobox";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { labelText } from "@/shared/pickers/label-text";

export type ComboboxDrawerProps<T> = {
  id: string;
  value: T | null;
  onValueChange: (next: T | null) => void;
  /** Text shown in the closed field (the chosen item's label, or "" for the placeholder). */
  display: string;
  /** Search text in the Drawer (the parent runs the query with it). */
  search: string;
  onSearchChange: (text: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly T[];
  itemToStringLabel: (item: T) => string;
  itemToStringValue: (item: T) => string;
  isItemEqualToValue: (a: T, b: T) => boolean;
  /** `ComboboxEmpty` + `ComboboxList` (shared with the desktop popover). */
  list: ReactNode;
  /** Placeholder of the search box in the Drawer (default "Search"). */
  searchPlaceholder?: string | undefined;
  /** Drawer title when the field has no visible label. */
  fallbackTitle: string;
  /** Accessible name of the open button ("Show people"); default "Show options". */
  triggerLabel?: string | undefined;
  /** Text of the button that clears the choice ("Clear selection" or the "All …" choice); omit for
   * a required choice that can't be emptied. */
  clearText?: string | undefined;
  /** Filter preloaded `items` on the client (default: the parent searches on the server). */
  clientFilter?: boolean | undefined;
  /** Max items rendered (client-filtered long lists). */
  limit?: number | undefined;
  disabled: boolean;
  placeholder: string;
  maxLength: number;
  onBlur: (() => void) | undefined;
  "aria-label"?: string | undefined;
  "aria-labelledby"?: string | undefined;
  "aria-describedby": string | undefined;
  "aria-invalid": boolean | undefined;
  "aria-required": boolean | undefined;
  name: string | undefined;
  className?: string | undefined;
};

export function ComboboxDrawer<T>(props: ComboboxDrawerProps<T>) {
  const { t } = useLingui();
  const fieldRef = useRef<HTMLInputElement>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState("");
  const { open, onOpenChange, value, disabled } = props;

  // Opened from outside (open on mount): take the title from the field's label once it is in the DOM.
  useLayoutEffect(() => {
    if (open && !title) {
      setTitle(labelText(fieldRef.current) || props["aria-label"] || props.fallbackTitle);
    }
  }, [open, title, props]);

  const openDrawer = () => {
    if (disabled) return;
    setTitle(labelText(fieldRef.current) || props["aria-label"] || props.fallbackTitle);
    props.onSearchChange("");
    onOpenChange(true);
  };

  return (
    <>
      <InputGroup className={props.className}>
        <InputGroupInput
          ref={fieldRef}
          id={props.id}
          name={props.name}
          readOnly
          // A tap opens the Drawer instead of raising the keyboard in place.
          inputMode="none"
          role="combobox"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={props["aria-label"]}
          aria-labelledby={props["aria-labelledby"]}
          aria-describedby={props["aria-describedby"]}
          aria-invalid={props["aria-invalid"]}
          aria-required={props["aria-required"]}
          disabled={disabled}
          placeholder={props.placeholder}
          value={props.display}
          className="cursor-pointer truncate"
          onClick={openDrawer}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
              e.preventDefault();
              openDrawer();
            }
          }}
          onBlur={props.onBlur}
        />
        {/* Same open button as every desktop combobox (F-1); not a Tab stop, the field opens it. */}
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="icon-xs"
            tabIndex={-1}
            aria-label={props.triggerLabel ?? t`Show options`}
            disabled={disabled}
            onClick={openDrawer}
          >
            <ChevronDownIcon className="pointer-events-none size-4 text-muted-foreground" />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent
          finalFocus={fieldRef}
          // Touch (or an open from code, e.g. "Link knowledge" mounting the picker, on a coarse
          // pointer): the sheet itself, so no virtual keyboard covers the list. Mouse, keyboard and
          // an open from code on a fine pointer: the search box, so typing filters at once as in
          // the desktop combobox.
          initialFocus={(openType) => {
            const box = searchBoxRef.current;
            const touch =
              openType === "touch" ||
              openType === "pen" ||
              (!openType && window.matchMedia("(pointer: coarse)").matches);
            if (touch) return box?.closest<HTMLElement>("[role=dialog]") ?? true;
            return box?.querySelector<HTMLInputElement>("input") ?? true;
          }}
          className="pb-[max(1rem,env(safe-area-inset-bottom))] data-[swipe-axis=y]:[--drawer-height:min(32rem,calc(100dvh-6rem))]"
        >
          <DrawerHeader>
            <DrawerTitle>{title}</DrawerTitle>
          </DrawerHeader>
          <div
            ref={searchBoxRef}
            data-base-ui-swipe-ignore=""
            className="flex min-h-0 flex-1 flex-col gap-2 p-4"
          >
            <Combobox
              inline
              open={open}
              onOpenChange={(next) => {
                if (!next) onOpenChange(false);
              }}
              items={props.items as T[]}
              inputValue={props.search}
              onInputValueChange={props.onSearchChange}
              {...(props.clientFilter ? {} : { filter: null })}
              {...(props.limit ? { limit: props.limit } : {})}
              itemToStringLabel={props.itemToStringLabel}
              itemToStringValue={props.itemToStringValue}
              isItemEqualToValue={props.isItemEqualToValue}
              value={value}
              onValueChange={(next: T | null) => {
                props.onValueChange(next);
                onOpenChange(false);
              }}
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
            {value && props.clearText ? (
              <Button
                type="button"
                variant="outline"
                className="shrink-0"
                onClick={() => {
                  props.onValueChange(null);
                  onOpenChange(false);
                }}
              >
                {props.clearText}
              </Button>
            ) : null}
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}
