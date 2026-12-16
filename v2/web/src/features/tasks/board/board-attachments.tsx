import { plural } from "@lingui/core/macro";
import { PaperclipIcon } from "lucide-react";

export function BoardAttachments({ count }: { count: number }) {
  if (count <= 0) return null;
  const label = plural(count, { one: "# attachment", other: "# attachments" });
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="font-numeric inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums"
      data-board-attachments={count}
    >
      <PaperclipIcon aria-hidden="true" className="size-3.5" />
      <span aria-hidden="true">{count}</span>
    </span>
  );
}
