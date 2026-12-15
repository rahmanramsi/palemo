import { useLingui } from "@lingui/react/macro";
import { useState, type RefObject } from "react";
import { TZDate } from "react-day-picker";
import { enUS } from "react-day-picker/locale/en-US";
import { id } from "react-day-picker/locale/id";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Popover, PopoverContent, PopoverTitle } from "@/components/ui/popover";
import { useFormat } from "@/shared/lib/format";
import { useIsMobile } from "@/shared/overlays/use-media-query";
import { isoDateParts, toIsoDate } from "@/shared/pickers/date-text";

export type DateRangeValue = { from: string; to: string };

function zoned(value: string, timeZone: string): TZDate | undefined {
  const parts = value ? isoDateParts(value) : null;
  if (!parts) return undefined;
  const [y, m, d] = parts;
  return new TZDate(y, m - 1, d, timeZone);
}

function isoInZone(date: Date, timeZone: string): string {
  const z = new TZDate(date, timeZone);
  return toIsoDate(z.getFullYear(), z.getMonth() + 1, z.getDate()) ?? "";
}

function RangeCalendar({
  value,
  onChange,
}: {
  value: DateRangeValue;
  onChange: (next: DateRangeValue, done: boolean) => void;
}) {
  const { t, i18n } = useLingui();
  const format = useFormat();
  const timeZone = format.timeZone;
  const [start, setStart] = useState<string | null>(null);
  const from = zoned(start ?? value.from, timeZone);
  const to = start ? from : zoned(value.to || value.from, timeZone);
  const month = to ?? from;
  const hasValue = Boolean(value.from || value.to);
  return (
    <div className="grid gap-2 p-2">
      <Calendar
        mode="range"
        autoFocus
        fixedWeeks
        timeZone={timeZone}
        locale={i18n.locale.startsWith("en") ? enUS : id}
        selected={from ? { from, to } : undefined}
        {...(month ? { defaultMonth: month } : {})}
        onSelect={(_range, day) => {
          const picked = isoInZone(day, timeZone);
          if (start === null) {
            setStart(picked);
            onChange({ from: picked, to: picked }, false);
            return;
          }
          const [a, b] = picked < start ? [picked, start] : [start, picked];
          setStart(null);
          onChange({ from: a, to: b }, true);
        }}
        footer={
          start
            ? t`Start: ${format.date(start)} · choose the end date`
            : hasValue
              ? format.dateRange(value.from || value.to, value.to || value.from)
              : ""
        }
      />
      {hasValue ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="w-fit pointer-coarse:h-11"
          onClick={() => {
            setStart(null);
            onChange({ from: "", to: "" }, true);
          }}
        >
          {t`Clear dates`}
        </Button>
      ) : null}
    </div>
  );
}

export default function DateRangePopup({
  open,
  onOpenChange,
  title,
  value,
  onChange,
  anchorRef,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  value: DateRangeValue;
  onChange: (next: DateRangeValue, done: boolean) => void;
  anchorRef: RefObject<HTMLElement | null>;
}) {
  const mobile = useIsMobile();
  if (mobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent
          finalFocus={anchorRef}
          className="items-center pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          <DrawerHeader className="w-full">
            <DrawerTitle>{title}</DrawerTitle>
          </DrawerHeader>
          <div data-base-ui-swipe-ignore="">
            <RangeCalendar value={value} onChange={onChange} />
          </div>
        </DrawerContent>
      </Drawer>
    );
  }
  return (
    <Popover
      open={open}
      onOpenChange={(next, details) => {
        const target = details.event?.target;
        if (!next && target instanceof Node && anchorRef.current?.contains(target)) return;
        onOpenChange(next);
      }}
    >
      <PopoverContent
        anchor={anchorRef}
        align="start"
        finalFocus={anchorRef}
        className="w-auto p-0"
      >
        <PopoverTitle className="sr-only">{title}</PopoverTitle>
        <RangeCalendar value={value} onChange={onChange} />
      </PopoverContent>
    </Popover>
  );
}
