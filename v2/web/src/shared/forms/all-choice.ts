/**
 * "All …" is a real choice, not a hint: the empty state of every filter reads in full-contrast text,
 * the same in a Select (`data-placeholder`) and in a combobox input (its `::placeholder`) (F-r5-050).
 * Muted placeholder text also fails 4.5:1 in dark mode.
 */
export const ALL_CHOICE_INPUT_CLASS = "[&_input]:placeholder:text-foreground";
