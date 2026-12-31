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
  items: readonly T[];
  itemToStringLabel: (item: T) => string;
  itemToStringValue: (item: T) => string;
  isItemEqualToValue: (a: T, b: T) => boolean;
  renderChip: (item: T) => ReactNode;
  removeLabel: (item: T) => string;
  search: string;
  onSearchChange: (text: string) => void;
  clientFilter?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  list: ReactNode;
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
