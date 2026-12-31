import { OverdueMark } from "@/shared/display/due-date";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export function OverdueDate({
  dueDate,
  inline = false,
}: {
  dueDate: string | null;
  inline?: boolean;
}) {
  const format = useFormat();
  if (!dueDate) return null;
  return (
    <span className={cn(inline ? "flex flex-wrap gap-x-1.5" : "grid justify-items-start")}>
      <time dateTime={dueDate} className="font-numeric whitespace-nowrap tabular-nums">
        {format.date(dueDate)}
      </time>
      <OverdueMark dueDate={dueDate} />
    </span>
  );
}
