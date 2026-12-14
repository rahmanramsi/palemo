// KPI weight editor (Q8, UX §7.5): all weights edited together, integers 1–100 (contract), live
// total, "Split evenly", PUT /objectives/{id}/kpi-weights with If-Match = objective version. Save
// stays enabled: an invalid total shows an error next to the total and moves focus there.
// In place (D-7, F-r5-026): each KPI row/card shows its own weight field (`input`), the KPI values
// stay visible, and total + Cancel / Split evenly / Save sit in a bar docked at the bottom (`bar`).
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Trans, useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { CheckIcon, CircleAlertIcon } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";

import { isPreconditionRequiredError } from "@/api/client";
import type { Kpi } from "@/api/generated/model/kpi";
import { reportError } from "@/app/error-reporter";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import { useSaveKpiWeights } from "@/features/objectives/mutations";
import { fetchLatestObjective } from "@/features/objectives/queries";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { indexedFieldErrors } from "@/shared/forms/indexed-field-errors";
import { NumberInput } from "@/shared/forms/number-input";
import { HelpPopover } from "@/shared/display/help-popover";
import { useFormat } from "@/shared/lib/format";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";
import { cn } from "@/shared/lib/utils";
import { namedFieldErrorText } from "@/shared/forms/form-field";

/** Equal split in integers, remainder to the first KPIs (same rule as the API, Q8). */
export function evenSplit(count: number): number[] {
  if (count === 0) return [];
  const base = Math.floor(100 / count);
  const rest = 100 - base * count;
  return Array.from({ length: count }, (_, i) => base + (i < rest ? 1 : 0));
}

/** Typed text that is not a whole number ("33,3", "33.3", "abc"): flagged while typing. */
function isNotWhole(text: string): boolean {
  const trimmed = text.trim();
  return trimmed !== "" && !/^\d+$/u.test(trimmed);
}

function parseWeight(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,3}$/u.test(trimmed)) return null;
  const value = Number(trimmed);
  return value >= 1 && value <= 100 ? value : null;
}

export interface WeightEditorParts {
  /** Props for the <form> that wraps the KPI table while editing. */
  formProps: {
    ref: RefObject<HTMLFormElement | null>;
    noValidate: true;
    "aria-label": string;
    onSubmit: (e: FormEvent) => void;
  };
  /** Server errors not tied to one weight (shown above the table). */
  alert: ReactNode;
  /**
   * The weight field of one KPI. DataTable renders both the table and the cards (CSS picks one),
   * so `where` keeps the two fields' ids apart; both edit the same value.
   */
  input: (kpi: Kpi, where: "row" | "card") => ReactNode;
  /** Total, Cancel, Split evenly and Save, docked at the bottom of the viewport. */
  bar: ReactNode;
}

export function useWeightEditor({
  objective,
  kpis,
  onDone,
}: {
  objective: { id: string; version: number };
  kpis: readonly Kpi[];
  onDone: () => void;
}): WeightEditorParts {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const format = useFormat();
  const queryClient = useQueryClient();
  const weights = useSaveKpiWeights();
  const totalId = useId();
  const totalRef = useRef<HTMLParagraphElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  // The "Set weights" button unmounts when editing starts: move focus to the first weight so
  // keyboard users do not land on <body> (WCAG 2.4.3).
  useEffect(() => {
    // The first VISIBLE weight (the table or the cards is display: none).
    [...(formRef.current?.querySelectorAll<HTMLInputElement>("input[data-weight]") ?? [])]
      .find((el) => el.checkVisibility())
      ?.focus();
  }, []);
  const [texts, setTexts] = useState<Record<string, string>>(() =>
    Object.fromEntries(kpis.map((k) => [k.id, String(k.weight)])),
  );
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<unknown>(undefined);

  // 422 `weights[i].weight` → row i (rows are sent in `kpis` order); other field errors → alert.
  const serverErrors = indexedFieldErrors(error, "weights");
  const textFor = (kpi: Kpi) => texts[kpi.id] ?? String(kpi.weight);
  const values = kpis.map((k) => parseWeight(textFor(k)));
  const total = values.reduce<number>((sum, v) => sum + (v ?? 0), 0);
  const invalidCount = values.filter((v) => v === null).length;
  const totalOk = total === 100 && invalidCount === 0;
  const announced = useDebouncedValue(total);
  const diff = 100 - total;
  const totalText = format.percent(total);
  const announcedText = format.percent(announced);
  const diffText = format.percent(Math.abs(diff));

  const save = async () => {
    setSubmitted(true);
    if (!totalOk || weights.isPending) {
      totalRef.current?.focus();
      return;
    }
    setError(undefined);
    try {
      await weights.save(
        objective,
        kpis.map((k, i) => ({ kpi_id: k.id, weight: values[i] ?? 0 })),
      );
      toast.add({ type: "success", title: t`KPI weights saved` });
      onDone();
    } catch (e) {
      if (isPreconditionRequiredError(e)) reportError(e);
      setError(e);
    }
  };

  const input = (kpi: Kpi, where: "row" | "card") => {
    const i = kpis.findIndex((k) => k.id === kpi.id);
    if (i < 0) return null;
    const serverCode = serverErrors.byIndex.get(i);
    const notWhole = isNotWhole(textFor(kpi));
    const invalid = notWhole || (submitted && values[i] === null) || serverCode !== undefined;
    const inputId = `${totalId}-${where}-${kpi.id}`;
    const name = kpi.name;
    return (
      <span className="inline-grid gap-1">
        <span className="inline-flex items-center gap-2">
          {/* The card shows "Weight" as its row's term (F-r6-019): the label stays for AT. */}
          <label
            htmlFor={inputId}
            className={where === "card" ? "sr-only" : "text-xs text-muted-foreground"}
          >
            {t`Weight`}
            <span className="sr-only"> {name}</span>
          </label>
          <NumberInput
            id={inputId}
            data-weight=""
            className="w-24"
            suffix="%"
            integer
            value={textFor(kpi)}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? `${inputId}-error` : undefined}
            onValueChange={(text) => setTexts((prev) => ({ ...prev, [kpi.id]: text }))}
          />
        </span>
        {invalid ? (
          <span id={`${inputId}-error`} className="text-sm text-destructive">
            {notWhole
              ? t`Enter a whole number from 1 to 100`
              : serverCode !== undefined && values[i] !== null
                ? namedFieldErrorText(i18n, { code: serverCode, field: "weight" })
                : t`Enter a whole number from 1 to 100`}
          </span>
        ) : null}
      </span>
    );
  };

  const bar = (
    <div
      data-sticky-footer=""
      className="sticky bottom-(--shell-bottom-h) z-20 -mx-4 grid gap-2 border-t bg-background px-4 py-3 sm:mx-0 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:rounded-xl sm:border sm:px-3"
    >
      <div className="flex min-w-0 items-center gap-1">
        <p
          ref={totalRef}
          tabIndex={-1}
          className={cn(
            "flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            totalOk
              ? "bg-status-on-track-bg text-status-on-track"
              : submitted
                ? "bg-destructive/10 text-destructive"
                : "bg-muted",
          )}
        >
          {totalOk ? (
            <CheckIcon aria-hidden="true" className="size-4 shrink-0" />
          ) : (
            <CircleAlertIcon aria-hidden="true" className="size-4 shrink-0" />
          )}
          <span className="font-numeric font-medium tabular-nums">{t`Total ${totalText}`}</span>
          {!totalOk && invalidCount === 0 ? (
            <span>
              {diff > 0 ? t`Increase weights by ${diffText}` : t`Reduce weights by ${diffText}`}
            </span>
          ) : null}
          {invalidCount > 0 ? <span>{t`Fix the highlighted weights`}</span> : null}
        </p>
        {/* The rule sits behind "?" (W-5, F-r4-033); errors and the total say what to fix. */}
        <HelpPopover label={t`KPI weights`}>
          <Trans>Whole numbers from 1 to 100 that add up to 100%</Trans>
        </HelpPopover>
      </div>
      {/* Announced after typing pauses (±300 ms), not on every keystroke (UX §7.5). */}
      <p role="status" className="sr-only">
        {t`Total ${announcedText}`}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="pointer-coarse:h-11" onClick={onDone}>
          {t`Cancel`}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="pointer-coarse:h-11"
          onClick={() => {
            const split = evenSplit(kpis.length);
            setTexts(Object.fromEntries(kpis.map((k, i) => [k.id, String(split[i] ?? 0)])));
          }}
        >
          {t`Split evenly`}
        </Button>
        <Button
          type="submit"
          className="pointer-coarse:h-11"
          aria-disabled={weights.isPending || undefined}
        >
          {weights.isPending ? t`Saving…` : t`Save weights`}
        </Button>
      </div>
    </div>
  );

  return {
    formProps: {
      ref: formRef,
      noValidate: true,
      "aria-label": t`Set KPI weights`,
      onSubmit: (e) => {
        e.preventDefault();
        void save();
      },
    },
    alert: (
      <FormErrorAlert
        error={error}
        unmappedFieldErrors={serverErrors.rest}
        onLoadLatest={() => {
          setError(undefined);
          // Keep the typed weights; the refetched objective supplies the version for the next save.
          void fetchLatestObjective(queryClient, objective.id);
        }}
      />
    ),
    input,
    bar,
  };
}
