import { useState } from "react";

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
