import { useState } from "react";

/**
 * For overlays that stay mounted after their first open: `opening` increases on every open (use
 * it as a `key` so forms start fresh) and `dirty` resets on close. Derived during render, no effect.
 */
export function useOpening(open: boolean) {
  const [dirty, setDirty] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  const [opening, setOpening] = useState(0);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpening((n) => n + 1);
    else setDirty(false);
  }
  return { dirty, setDirty, opening };
}
