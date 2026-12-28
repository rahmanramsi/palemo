import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import type { SnoozePreset } from "@/api/generated/model/snoozePreset";

export const snoozePresetLabels: Record<SnoozePreset, MessageDescriptor> = {
  one_hour: msg`1 hour`,
  three_hours: msg`3 hours`,
  one_day: msg`1 day`,
  three_days: msg`3 days`,
  one_week: msg`1 week`,
};

const slotFormatters = new Map<string, Intl.DateTimeFormat>();

export function slotLabel(locale: string, slot: string): string {
  const [hour = 0, minute = 0] = slot.split(":").map(Number);
  let f = slotFormatters.get(locale);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: "UTC",
    });
    slotFormatters.set(locale, f);
  }
  return f.format(Date.UTC(2000, 0, 1, hour, minute));
}
