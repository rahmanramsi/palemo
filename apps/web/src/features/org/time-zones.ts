import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export type TimeZoneOption = {
  id: string;
  hint?: MessageDescriptor;
};

export const indonesianTimeZones: readonly TimeZoneOption[] = [
  { id: "Asia/Jakarta", hint: msg`WIB (UTC+7), Western Indonesia` },
  { id: "Asia/Pontianak", hint: msg`WIB (UTC+7), West Kalimantan` },
  { id: "Asia/Makassar", hint: msg`WITA (UTC+8), Central Indonesia` },
  { id: "Asia/Jayapura", hint: msg`WIT (UTC+9), Eastern Indonesia` },
];

let all: TimeZoneOption[] | undefined;

export function timeZoneOptions(current?: string): TimeZoneOption[] {
  if (!all) {
    const first = new Set(indonesianTimeZones.map((z) => z.id));
    let names: string[] = [];
    try {
      names = Intl.supportedValuesOf("timeZone");
    } catch {}
    if (!names.includes("UTC")) names = [...names, "UTC"];
    all = [
      ...indonesianTimeZones,
      ...names
        .filter((n) => !first.has(n))
        .sort()
        .map((id) => ({ id })),
    ];
  }
  if (current && !all.some((z) => z.id === current)) return [{ id: current }, ...all];
  return all;
}
