import type { MessageDescriptor } from "@lingui/core";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useState } from "react";

import type { AuditEvent } from "@/api/generated/model/auditEvent";
import { Button } from "@/components/ui/button";
import {
  auditFieldLabels,
  divisionIdKeys,
  PEOPLE_KEY,
  recordIdKeys,
  TEXT_DIGEST_SUFFIXES,
  userIdKeys,
} from "@/features/audit/field-labels";
import { normalizeEntityType } from "@/features/audit/labels";
import { enumLabels } from "@/features/audit/value-labels";
import { peopleRoleLabels } from "@/features/objectives/labels";
import { isSensitiveKey } from "@/features/audit/schemas";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { useFormat } from "@/shared/lib/format";

const PREVIEW_CHARS = 600;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const HIDDEN = "[hidden]";
const MAX_REDACT_DEPTH = 8;
type Side = Record<string, unknown> | null;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function shortId(id: string): string {
  return UUID.test(id) ? id.slice(0, 8) : id;
}

function redactSecretLookingKeys(value: unknown, depth = 0): unknown {
  if (depth > MAX_REDACT_DEPTH || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => redactSecretLookingKeys(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = isSensitiveKey(k) ? HIDDEN : redactSecretLookingKeys(v, depth + 1);
  }
  return out;
}

function toText(value: unknown): string {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}

function idsText(value: unknown, nameOf: (id: string) => string | undefined): string | null {
  const ids = Array.isArray(value) ? value : [value];
  if (!ids.every((id): id is string => typeof id === "string")) return null;
  return ids.map((id) => nameOf(id) ?? shortId(id)).join(", ");
}

function peopleText(
  value: unknown,
  names: ReadonlyMap<string, string>,
  roleLabel: (role: string) => string,
): string | null {
  if (!Array.isArray(value) || !value.every((v): v is string => typeof v === "string")) return null;
  return value
    .map((entry) => {
      const [id = "", role = ""] = entry.split(":");
      return `${names.get(id) ?? shortId(id)} (${roleLabel(role)})`;
    })
    .join("\n");
}

const NESTED_KEYS = ["checkin"] as const;
const UNDO_STATE_KEY = "restore";
const NUMBER_KEYS = new Set(["value"]);

function flattenNested(side: Side): Side {
  if (side === null) return null;
  let out: Record<string, unknown> | null = null;
  if (Object.hasOwn(side, UNDO_STATE_KEY)) {
    out = { ...side };
    delete out[UNDO_STATE_KEY];
  }
  for (const key of NESTED_KEYS) {
    const nested = side[key];
    if (nested === null || typeof nested !== "object" || Array.isArray(nested)) continue;
    out ??= { ...side };
    delete out[key];
    for (const [k, v] of Object.entries(nested)) if (!Object.hasOwn(out, k)) out[k] = v;
  }
  return out ?? side;
}

function periodLabel(side: Side): string | null {
  const start = side?.["period_start"];
  const frequency = side?.["frequency"];
  if (typeof start !== "string" || !ISO_DATE.test(start)) return null;
  const [year, month, day] = start.split("-");
  if (day !== "01") return null;
  const m = Number(month);
  if (frequency === "monthly") return `${year}-${month}`;
  if (frequency === "quarterly") return m % 3 === 1 ? `${year}-Q${(m + 2) / 3}` : null;
  if (frequency === "yearly") return m === 1 ? `${year}` : null;
  return null;
}

function sameValue(before: Side, after: Side, key: string): boolean {
  if (!before || !after || !Object.hasOwn(before, key) || !Object.hasOwn(after, key)) return false;
  return JSON.stringify(before[key]) === JSON.stringify(after[key]);
}

function DigestText({ before, after }: { before: Side; after: Side }) {
  const { t } = useLingui();
  const digest = (side: Side) => side?.["sha256"];
  const b = digest(before);
  const a = digest(after);
  let text: string;
  if (before === null) text = a == null ? t`Empty` : t`Added`;
  else if (after === null) text = t`Removed`;
  else if (a === b) text = t`Unchanged`;
  else if (a == null) text = t`Removed`;
  else if (b == null) text = t`Added`;
  else text = t`Changed`;
  return <p className="text-sm">{text}</p>;
}

function ValueText({
  value,
  present,
  labels,
  names: refNames,
  people,
  idKey,
  numeric,
  display,
}: {
  display?: string | null | undefined;
  value: unknown;
  present: boolean;
  labels?: Record<string, MessageDescriptor> | undefined;
  names?: ReadonlyMap<string, string> | undefined;
  people?: boolean;
  idKey?: boolean;
  numeric?: boolean;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const format = useFormat();
  const [expanded, setExpanded] = useState(false);
  if (!present) return <p className="text-sm text-muted-foreground italic">{t`Not set`}</p>;
  if (value === null) return <p className="text-sm text-muted-foreground italic">{t`Empty`}</p>;
  if (display) return <p className="font-numeric text-sm tabular-nums">{display}</p>;
  const label = typeof value === "string" && labels ? labels[value] : undefined;
  if (label) return <p className="text-sm">{i18n._(label)}</p>;
  if (typeof value === "boolean") return <p className="text-sm">{value ? t`Yes` : t`No`}</p>;
  if (numeric && typeof value === "number") {
    return <p className="font-numeric text-sm tabular-nums">{format.number(value)}</p>;
  }
  if (typeof value === "string" && ISO_DATE.test(value)) {
    return <p className="font-numeric text-sm tabular-nums">{format.date(value)}</p>;
  }
  if (typeof value === "string" && TIMESTAMP.test(value)) {
    return <p className="font-numeric text-sm tabular-nums">{format.dateTime(value)}</p>;
  }
  const names = people
    ? peopleText(value, refNames ?? new Map(), (role) => {
        const roleLabel = peopleRoleLabels[role as keyof typeof peopleRoleLabels];
        return roleLabel ? i18n._(roleLabel) : role;
      })
    : refNames
      ? idsText(value, (id) => refNames.get(id))
      : idKey
        ? idsText(value, () => undefined)
        : null;
  if (names === "") return <p className="text-sm text-muted-foreground italic">{t`Empty`}</p>;
  if (names !== null) {
    return <p className="text-sm whitespace-pre-line [overflow-wrap:anywhere]">{names}</p>;
  }
  const text = toText(value);
  const long = text.length > PREVIEW_CHARS;
  const shown = long && !expanded ? `${text.slice(0, PREVIEW_CHARS)}…` : text;
  return (
    <div className="grid gap-1">
      <pre className="max-h-96 overflow-auto rounded-lg bg-muted px-2 py-1.5 font-mono text-xs break-words whitespace-pre-wrap">
        {shown}
      </pre>
      {long ? (
        <Button
          type="button"
          variant="link"
          size="sm"
          className="justify-self-start px-0"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? t`Show less` : t`Show more`}
        </Button>
      ) : null}
    </div>
  );
}

export function AuditDiff({ event }: { event: AuditEvent }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const periodText = usePeriodText();
  const before: Side = flattenNested(event.before);
  const after: Side = flattenNested(event.after);
  const entityType = normalizeEntityType(event.entity_type);
  const rawKeys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])];
  const digestBases = new Set(
    rawKeys
      .filter((k) => k.endsWith("_sha256"))
      .map((k) => k.slice(0, -"_sha256".length))
      .filter((base) => rawKeys.includes(`${base}_bytes`)),
  );
  const isDigestPart = (k: string) =>
    TEXT_DIGEST_SUFFIXES.some(
      (suffix) => k.endsWith(suffix) && digestBases.has(k.slice(0, -suffix.length)),
    );
  const keys = [...rawKeys.filter((k) => !isDigestPart(k)), ...digestBases].sort();
  const refNames = new Map(Object.entries(event.refs ?? {}).map(([id, ref]) => [id, ref.name]));
  const digestSide = (side: Side, base: string): Side =>
    side === null ? null : { sha256: side[`${base}_sha256`] };
  const deleted = before !== null && after === null;
  const sides = [
    ...(before !== null ? [{ id: "before", label: t`Before`, data: before }] : []),
    ...(after !== null ? [{ id: "after", label: t`After`, data: after }] : []),
  ];
  const periodDisplay = (data: Side) => {
    const label = periodLabel(data);
    return label ? periodText(label, true) : null;
  };

  if (keys.length === 0) {
    return <p className="text-sm text-muted-foreground">{t`No field changes`}</p>;
  }

  return (
    <div className="grid gap-2">
      {deleted ? (
        <p className="text-xs font-medium text-muted-foreground">
          {event.action.endsWith(".delete") ? t`Before deletion` : t`Before`}
        </p>
      ) : null}
      <dl className="grid gap-4">
        {keys.map((key) => {
          const hidden = isSensitiveKey(key);
          const labels = hidden ? undefined : enumLabels(entityType, key);
          const fieldLabel = auditFieldLabels[key];
          const shown = !hidden && sameValue(before, after, key) ? sides.slice(-1) : sides;
          return (
            <div key={key} className="grid gap-1.5 border-b pb-4 last:border-b-0">
              <dt>
                {fieldLabel ? (
                  <span className="text-sm font-semibold">{i18n._(fieldLabel)}</span>
                ) : (
                  <code className="text-sm font-semibold break-all">{key}</code>
                )}
              </dt>
              {digestBases.has(key) ? (
                <dd>
                  <DigestText before={digestSide(before, key)} after={digestSide(after, key)} />
                </dd>
              ) : (
                <dd className={shown.length > 1 ? "grid gap-2 sm:grid-cols-2" : "grid gap-2"}>
                  {shown.map((side) => (
                    <div key={side.id} className="grid min-w-0 content-start gap-1">
                      {shown.length > 1 ? (
                        <span className="text-xs font-medium text-muted-foreground">
                          {side.label}
                        </span>
                      ) : null}
                      <ValueText
                        value={hidden ? HIDDEN : redactSecretLookingKeys(side.data[key])}
                        present={Object.hasOwn(side.data, key)}
                        labels={labels}
                        names={
                          divisionIdKeys.has(key) ||
                          userIdKeys.has(key) ||
                          recordIdKeys.has(key) ||
                          key === PEOPLE_KEY
                            ? refNames
                            : undefined
                        }
                        people={key === PEOPLE_KEY}
                        idKey={key.endsWith("_id") || key.endsWith("_ids")}
                        numeric={NUMBER_KEYS.has(key)}
                        display={
                          key === "period_start" && !hidden ? periodDisplay(side.data) : undefined
                        }
                      />
                    </div>
                  ))}
                </dd>
              )}
            </div>
          );
        })}
      </dl>
    </div>
  );
}
