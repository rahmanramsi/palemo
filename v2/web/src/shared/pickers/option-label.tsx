// The one option layout for comboboxes (UX §8.6 F-6, F-14): the primary label wraps and is never
// truncated; secondary text (divisions, IANA id, kind) sits muted on its own line below it, so a
// long secondary text can't squeeze the name at phone width (it is clamped to two lines instead).
import type { ReactNode } from "react";

export function OptionLabel({ label, detail }: { label: ReactNode; detail?: ReactNode }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col py-0.5">
      <span className="[overflow-wrap:anywhere]">{label}</span>
      {detail ? (
        // Secondary text may be long (many divisions): at most two lines; the label is never cut.
        <span className="line-clamp-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {detail}
        </span>
      ) : null}
    </span>
  );
}
