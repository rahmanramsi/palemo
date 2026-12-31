import type { ReactNode } from "react";

export function SectionHeading({
  id,
  title,
  more,
}: {
  id: string;
  title: string;
  more?: ReactNode;
}) {
  return (
    <div className="flex min-h-7 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2 id={id} className="font-heading text-base font-semibold">
        {title}
      </h2>
      {more ? (
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">{more}</div>
      ) : null}
    </div>
  );
}
