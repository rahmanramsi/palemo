export function divisionInitials(prefix: string | undefined): string {
  return Array.from(prefix ?? "")
    .slice(0, 3)
    .join("");
}

export function DivisionTile({ prefix }: { prefix: string | undefined }) {
  return (
    <span
      aria-hidden="true"
      data-division-tile=""
      className="grid size-7 shrink-0 place-items-center rounded-md bg-foreground/10 font-numeric text-[0.625rem] font-semibold text-foreground"
    >
      {divisionInitials(prefix)}
    </span>
  );
}
