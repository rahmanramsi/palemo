import { useFormat } from "@/shared/lib/format";

export function useUpdatedDate() {
  const format = useFormat();
  return (at: string) => {
    const day = format.timestampDay(at);
    const thisYear = format.timestampDay(new Date().toISOString()).slice(0, 4);
    return {
      text: day.startsWith(thisYear) ? format.shortDate(day) : format.date(day),
      full: format.dateTime(at),
    };
  };
}

export function UpdatedDate({ at }: { at: string }) {
  const { text, full } = useUpdatedDate()(at);
  return (
    <time dateTime={at} title={full} className="whitespace-nowrap tabular-nums">
      {text}
    </time>
  );
}
