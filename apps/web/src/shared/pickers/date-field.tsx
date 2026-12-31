import type { MessageDescriptor } from "@lingui/core";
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
import { dateOrder, isoDateParts, parseDateText } from "@/shared/pickers/date-text";
import { labelText } from "@/shared/pickers/label-text";
import { FieldErrorMessage } from "@/shared/forms/field-error-message";

const DateFieldPopup = lazyWithRetry(() => import("@/shared/pickers/date-field-popup"));

type TextError = "format" | "min" | "max" | null;

export type DateFieldProps = Omit<
  ComponentProps<"input">,
  "type" | "value" | "onChange" | "min" | "max" | "defaultValue"
> & {
  value: string;
  onValueChange: (value: string) => void;
  min?: string | undefined;
  minError?: MessageDescriptor | undefined;
  max?: string | undefined;
};

export function DateField({
  value,
  onValueChange,
  onBlur,
  onFocus,
  min,
  minError,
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
  const [draft, setDraft] = useState<string | null>(null);
  const [textError, setTextError] = useState<TextError>(null);
  const textErrorRef = useRef<TextError>(null);
  const [open, setOpen] = useState(false);
  const [popupReady, setPopupReady] = useState(false);
  const [title, setTitle] = useState("");
  const mounted = useMountAfterFirstOpen(open);
  const [announcement, setAnnouncement] = useState("");

  const pattern = i18n._(order === "dmy" ? msg`DD/MM/YYYY` : msg`MM/DD/YYYY`);
  const shown = isoDateParts(value) ? format.date(value) : "";
  const text = draft ?? shown;
  useReportUnsavedText(draft !== null && draft.trim() !== shown);

  function messageFor(kind: TextError): string | null {
    if (kind === "format") return i18n._(msg`Enter the date as ${pattern}`);
    if (kind === "min" && minError) return i18n._(minError);
    if (kind === "min" && min) return i18n._(msg`Enter a date on or after ${format.date(min)}`);
    if (kind === "max" && max) return i18n._(msg`Enter a date on or before ${format.date(max)}`);
    return null;
  }

  function showError(kind: TextError) {
    textErrorRef.current = kind;
    setTextError(kind);
    reportError?.(messageFor(kind));
  }

  useEffect(() => () => reportError?.(null), [reportError]);

  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    const blockSubmitWhileTextIsNotADate = (e: Event) => {
      if (textErrorRef.current === null) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      inputRef.current?.focus();
    };
    form.addEventListener("submit", blockSubmitWhileTextIsNotADate);
    return () => form.removeEventListener("submit", blockSubmitWhileTextIsNotADate);
  }, []);

  function preload() {
    void DateFieldPopup.preload().then((m) => {
      if (!m) return;
      m.preloadCalendar();
      setPopupReady(true);
    });
  }

  function commit(): boolean {
    if (draft === null) return textErrorRef.current === null;
    const parsed = parseDateText(draft, order, i18n.locale);
    let kind: TextError = null;
    if (parsed === null) kind = "format";
    else if (parsed && min && parsed < min) kind = "min";
    else if (parsed && max && parsed > max) kind = "max";
    if (kind !== null || parsed === null) {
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
          autoComplete="off"
          placeholder={props.placeholder ?? pattern}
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
      <span id={hintId} className="sr-only">
        {pattern}
      </span>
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
