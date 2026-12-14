// The one date field (UX §8.6 F-9, K-UX16b) for API `format: date` values (`YYYY-MM-DD`): a typed
// text input (locale order, visible format hint, parsed on blur/Enter) plus a calendar button. The
// calendar opens in a Popover on desktop and a bottom Drawer on phones; both and react-day-picker
// are lazy-loaded (F-15/F-16), preloaded when the input or button gets focus or hover. Use inside
// `FormField` (spread `control`); the value is the ISO string, "" while empty (send `null`/omit per
// the request schema).
//
// Text that is not a date (or is outside `min`/`max`) stays in the box with an error, the value is
// not changed, and the surrounding <form> cannot submit until it is fixed (F-9). Inside a FormField
// the error shows in the field's error slot and marks the Field invalid.
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { CalendarIcon, LoaderCircleIcon } from "lucide-react";
import {
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
} from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { LoadingStatus } from "@/shared/async/skeletons";
import { useReportControlError } from "@/shared/forms/form-field";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { useReportUnsavedText } from "@/shared/overlays/unsaved-text";
import { useMountAfterFirstOpen } from "@/shared/overlays/use-overlay-param";
import { dateOrder, formatDateText, parseDateText } from "@/shared/pickers/date-text";
import { labelText } from "@/shared/pickers/label-text";
import { FieldErrorMessage } from "@/shared/forms/field-error-message";

const DateFieldPopup = lazyWithRetry(() => import("@/shared/pickers/date-field-popup"));

type TextError = "format" | "min" | "max" | null;

export type DateFieldProps = Omit<
  ComponentProps<"input">,
  "type" | "value" | "onChange" | "min" | "max" | "defaultValue"
> & {
  /** `YYYY-MM-DD` or "". */
  value: string;
  onValueChange: (value: string) => void;
  /** `YYYY-MM-DD` bounds for the calendar and typed text (e.g. `min={startDate}` on an end date). */
  min?: string | undefined;
  max?: string | undefined;
};

export function DateField({
  value,
  onValueChange,
  onBlur,
  onFocus,
  min,
  max,
  className,
  disabled,
  "aria-describedby": describedBy,
  "aria-invalid": ariaInvalid,
  ...props
}: DateFieldProps) {
  const { i18n } = useLingui();
  const format = useFormat();
  const order = dateOrder(i18n.locale);
  const reportError = useReportControlError();
  const hintId = useId();
  const errorId = useId();
  const groupRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Text being edited (null = show the formatted value).
  const [draft, setDraft] = useState<string | null>(null);
  const [textError, setTextError] = useState<TextError>(null);
  // Read by the form submit guard in the same tick as the blur that sets it.
  const textErrorRef = useRef<TextError>(null);
  const [open, setOpen] = useState(false);
  const [popupReady, setPopupReady] = useState(false);
  const [title, setTitle] = useState("");
  const mounted = useMountAfterFirstOpen(open);
  // F-7: the calendar closes on a pick, taking its footer live region with it; this one stays.
  const [announcement, setAnnouncement] = useState("");

  const pattern = i18n._(order === "dmy" ? msg`DD/MM/YYYY` : msg`MM/DD/YYYY`);
  const text = draft ?? formatDateText(value, order);
  // Typed but not (yet) a value: the overlay counts it as a change (F-r8-038).
  useReportUnsavedText(draft !== null && draft.trim() !== formatDateText(value, order));

  function messageFor(kind: TextError): string | null {
    if (kind === "format") return i18n._(msg`Enter the date as ${pattern}`);
    if (kind === "min" && min) return i18n._(msg`Enter a date on or after ${format.date(min)}`);
    if (kind === "max" && max) return i18n._(msg`Enter a date on or before ${format.date(max)}`);
    return null;
  }

  function showError(kind: TextError) {
    textErrorRef.current = kind;
    setTextError(kind);
    reportError?.(messageFor(kind));
  }

  // Clear the FormField error if this field goes away while showing one.
  useEffect(() => () => reportError?.(null), [reportError]);

  // F-9: a mistyped date must not be submitted as "no date". Block the form's submit (before
  // React's delegated onSubmit runs) and send focus back here.
  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    const guard = (e: Event) => {
      if (textErrorRef.current === null) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      inputRef.current?.focus();
    };
    form.addEventListener("submit", guard);
    return () => form.removeEventListener("submit", guard);
  }, []);

  function preload() {
    void DateFieldPopup.preload().then((m) => {
      if (!m) return;
      m.preloadCalendar();
      setPopupReady(true);
    });
  }

  /** Parses the typed text; true when it was accepted (or nothing was typed). */
  function commit(): boolean {
    if (draft === null) return textErrorRef.current === null;
    const parsed = parseDateText(draft, order);
    let kind: TextError = null;
    if (parsed === null) kind = "format";
    else if (parsed && min && parsed < min) kind = "min";
    else if (parsed && max && parsed > max) kind = "max";
    if (kind !== null || parsed === null) {
      // Keep the typed text so it can be fixed; the saved value is unchanged.
      showError(kind);
      return false;
    }
    setDraft(null);
    showError(null);
    if (parsed !== value) onValueChange(parsed);
    return true;
  }

  function openCalendar() {
    preload();
    commit();
    setTitle(labelText(inputRef.current) || i18n._(msg`Date`));
    setOpen(true);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && draft !== null) {
      // Commit first, then submit as Enter would have, after React has rendered the new value
      // (filter forms read their state in onSubmit).
      e.preventDefault();
      const form = e.currentTarget.form;
      const hasSubmit = form?.querySelector(
        "button[type='submit'], input[type='submit'], button:not([type])",
      );
      if (commit() && form && hasSubmit) setTimeout(() => form.requestSubmit(), 0);
    } else if (e.key === "ArrowDown" && e.altKey) {
      e.preventDefault();
      openCalendar();
    }
  }

  const ownError = reportError ? null : messageFor(textError);
  const loading = open && !popupReady;
  const buttonLabel = value
    ? i18n._(msg`Choose date, ${format.date(value)} selected`)
    : i18n._(msg`Choose date`);

  return (
    <div className={cn("grid w-full gap-1 sm:w-48", className)}>
      <InputGroup ref={groupRef} data-disabled={disabled || undefined}>
        <InputGroupInput
          {...props}
          ref={inputRef}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          // No placeholder: the format hint below is the one visible hint (it would only repeat it,
          // cut off in narrow filter columns).
          disabled={disabled}
          value={text}
          aria-invalid={textError !== null || ariaInvalid || undefined}
          aria-describedby={
            [describedBy, hintId, ownError ? errorId : undefined].filter(Boolean).join(" ") ||
            undefined
          }
          onChange={(e) => {
            setDraft(e.target.value);
            if (textErrorRef.current !== null) showError(null);
          }}
          onFocus={(e) => {
            preload();
            onFocus?.(e);
          }}
          onBlur={(e) => {
            commit();
            onBlur?.(e);
          }}
          onKeyDown={onKeyDown}
          className="font-numeric tabular-nums"
        />
        <InputGroupAddon align="inline-end" className="py-0">
          <InputGroupButton
            ref={buttonRef}
            size="icon-xs"
            disabled={disabled}
            aria-label={buttonLabel}
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-busy={loading || undefined}
            onPointerEnter={preload}
            onFocus={preload}
            onClick={() => (open ? setOpen(false) : openCalendar())}
          >
            {loading ? (
              <LoaderCircleIcon aria-hidden="true" className="animate-spin" />
            ) : (
              <CalendarIcon aria-hidden="true" />
            )}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      {/* Same place and type as a FieldDescription (UX §8.1: hints under the control). */}
      <p
        id={hintId}
        className="font-numeric text-sm leading-normal text-muted-foreground tabular-nums"
      >
        {pattern}
      </p>
      {ownError ? <FieldErrorMessage id={errorId} messages={[ownError]} /> : null}
      <span role="status" className="sr-only">
        {announcement}
      </span>
      {mounted ? (
        <Suspense fallback={<LoadingStatus />}>
          <DateFieldPopup
            open={open}
            onOpenChange={setOpen}
            title={title}
            value={value}
            min={min}
            max={max}
            anchorRef={groupRef}
            triggerRef={buttonRef}
            onSelect={(next) => {
              setAnnouncement(i18n._(msg`Selected: ${format.date(next)}`));
              setDraft(null);
              showError(null);
              setOpen(false);
              if (next !== value) onValueChange(next);
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
