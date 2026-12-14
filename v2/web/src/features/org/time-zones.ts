// Organization time zone options (Tenant.timezone, IANA). Indonesian zones come first with their
// local abbreviations; the rest come from the browser's IANA list. The API validates the name
// (422 field `timezone` code `not_allowed` for unknown names or `Local`).
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export type TimeZoneOption = {
  id: string;
  /** Short local label, e.g. "WIB (UTC+7)"; Indonesian zones only. */
  hint?: MessageDescriptor;
};

export const indonesianTimeZones: readonly TimeZoneOption[] = [
  { id: "Asia/Jakarta", hint: msg`WIB (UTC+7), Western Indonesia` },
  { id: "Asia/Pontianak", hint: msg`WIB (UTC+7), West Kalimantan` },
  { id: "Asia/Makassar", hint: msg`WITA (UTC+8), Central Indonesia` },
  { id: "Asia/Jayapura", hint: msg`WIT (UTC+9), Eastern Indonesia` },
];

let all: TimeZoneOption[] | undefined;

/**
 * Indonesian zones, then every other IANA zone the browser knows (sorted), plus `current` when the
 * browser does not list it (e.g. "UTC" in some engines) so the saved value stays selectable.
 */
export function timeZoneOptions(current?: string): TimeZoneOption[] {
  if (!all) {
    const first = new Set(indonesianTimeZones.map((z) => z.id));
    let names: string[] = [];
    try {
      names = Intl.supportedValuesOf("timeZone");
    } catch {
      // Older engines: only the Indonesian zones (plus the saved one) are offered.
    }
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
