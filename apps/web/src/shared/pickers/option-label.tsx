import type { ReactNode } from "react";

export function OptionLabel({ label, detail }: { label: ReactNode; detail?: ReactNode }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col py-0.5">
      <span className="[overflow-wrap:anywhere]">{label}</span>
      {detail ? (
        <span className="line-clamp-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {detail}
        </span>
      ) : null}
    </span>
  );
}
