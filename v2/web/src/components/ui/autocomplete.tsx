"use client";

// Free-text input with suggestions (Base UI Autocomplete): the typed text is the value, items only
// suggest. Shares Input/Content/List/Empty with ./combobox (Base UI exports the same parts), so it
// looks and behaves like the Combobox; only the root and the item differ.
import { Autocomplete as AutocompletePrimitive } from "@base-ui/react";
import { cn } from "cn";

const Autocomplete = AutocompletePrimitive.Root;

function AutocompleteItem({ className, ...props }: AutocompletePrimitive.Item.Props) {
  return (
    <AutocompletePrimitive.Item
      data-slot="autocomplete-item"
      className={cn(
        "relative flex min-h-8 w-full cursor-default items-center gap-2 rounded-md px-1.5 py-1 text-sm outline-hidden select-none pointer-coarse:min-h-10 data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export { Autocomplete, AutocompleteItem };
