import { useLingui } from "@lingui/react/macro";
import { TZDate } from "react-day-picker";
import { enUS } from "react-day-picker/locale/en-US";
import { id } from "react-day-picker/locale/id";

import { Calendar } from "@/components/ui/calendar";
import { isoDateParts, toIsoDate } from "@/shared/pickers/date-text";
import { useFormat } from "@/shared/lib/format";

function zoned(value: string | undefined, timeZone: string): TZDate | undefined {
  const parts = value ? isoDateParts(value) : null;
  if (!parts) return undefined;
  const [y, m, d] = parts;
  return new TZDate(y, m - 1, d, timeZone);
}

function isoInZone(date: Date, timeZone: string): string {
  const z = new TZDate(date, timeZone);
  return toIsoDate(z.getFullYear(), z.getMonth() + 1, z.getDate()) ?? "";
}

export default function DateFieldCalendar({
  value,
  min,
  max,
  onSelect,
}: {
  value: string;
  min?: string | undefined;
  max?: string | undefined;
  onSelect: (value: string) => void;
}) {
  const { t, i18n } = useLingui();
  const format = useFormat();
  const timeZone = format.timeZone;
  const selected = zoned(value, timeZone);
  const before = zoned(min, timeZone);
  const after = zoned(max, timeZone);
  const month = selected ?? before;

  return (
    <Calendar
      mode="single"
      required
      autoFocus
      fixedWeeks
      timeZone={timeZone}
      locale={i18n.locale.startsWith("en") ? enUS : id}
      selected={selected}
      {...(month ? { defaultMonth: month } : {})}
      disabled={[...(before ? [{ before }] : []), ...(after ? [{ after }] : [])]}
      onSelect={(date) => onSelect(isoInZone(date, timeZone))}
      footer={value ? t`Selected: ${format.date(value)}` : ""}
    />
  );
}
