import { UserIcon } from "lucide-react";

import { initialsOf } from "@/shared/lib/initials";

export function PersonInitials({ name }: { name: string | null }) {
  if (name === null) {
    return (
      <span
        aria-hidden="true"
        className="grid size-6 shrink-0 place-items-center rounded-full border border-dashed border-input text-muted-foreground"
      >
        <UserIcon className="size-3.5" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      data-person-initials=""
      className="grid size-6 shrink-0 place-items-center rounded-full bg-foreground/10 font-heading text-[0.625rem] font-bold text-foreground"
    >
      {initialsOf(name)}
    </span>
  );
}
