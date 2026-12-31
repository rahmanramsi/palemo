import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type ComponentProps,
  type FocusEvent,
  type KeyboardEvent,
  type Ref,
} from "react";

import { createEchoGuard } from "@/shared/editor/echo-guard";
import type { FileHandler } from "@/shared/editor/files";
import { markdownLength } from "@/shared/editor/markdown-content";
import type MarkdownField from "@/shared/editor/markdown-field";
import { isSubmitKey } from "@/shared/editor/submit-key";
import { MarkdownTextarea, sourceOffset } from "@/shared/editor/markdown-textarea";
import type { MentionSource } from "@/shared/editor/mention";
import type { EditorStart } from "@/shared/editor/start-editing";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { cn } from "@/shared/lib/utils";

export type { FileHandler, FileSource } from "@/shared/editor/files";
export type { MentionSource } from "@/shared/editor/mention";
export type { MentionPerson } from "@/shared/editor/mention-tokens";

type Field = ComponentType<ComponentProps<typeof MarkdownField>>;

const LazyField = lazyWithRetry(() => import("@/shared/editor/markdown-field"));
let loadedField: Field | undefined;

async function markdownEditorReady(): Promise<void> {
  const module = await LazyField.preload();
  loadedField ??= module?.default;
}

const sizes = {
  sm: { text: "min-h-16", box: "max-h-[40dvh]" },
  md: { text: "min-h-24", box: "max-h-[50dvh]" },
} as const;

const textboxSelector = "textarea, [role='textbox']";

export type MarkdownEditorHandle = { focus: () => void };

export type MarkdownEditorProps = {
  ref?: Ref<MarkdownEditorHandle> | undefined;
  variant: "full" | "compact";
  value: string;
  onChange: (value: string) => void;
  id?: string | undefined;
  name?: string | undefined;
  "aria-label"?: string | undefined;
  "aria-labelledby"?: string | undefined;
  "aria-describedby"?: string | undefined;
  "aria-invalid"?: boolean | undefined;
  required?: boolean | undefined;
  placeholder?: string | undefined;
  maxLength?: number | undefined;
  size?: keyof typeof sizes | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  autoFocus?: boolean | undefined;
  mentions?: MentionSource | undefined;
  className?: string | undefined;
  textClassName?: string | undefined;
  onSubmit?: ((value: string) => void) | undefined;
  onEscape?: (() => void) | undefined;
  onFiles?: FileHandler | undefined;
  onFocus?: (() => void) | undefined;
  onBlur?: (() => void) | undefined;
};

type Held = { height: number; value: string };
type Opened = { Field: Field; start: EditorStart | null; held: Held | null };

const flag = (value: boolean | undefined) => (value ? "true" : undefined);

export function MarkdownEditor({
  ref,
  variant,
  value,
  onChange,
  id,
  name,
  "aria-label": label,
  "aria-labelledby": labelledBy,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  required,
  placeholder = "",
  maxLength,
  size = "md",
  disabled = false,
  readOnly = false,
  autoFocus = false,
  mentions,
  className,
  textClassName,
  onSubmit,
  onEscape,
  onFiles,
  onFocus,
  onBlur,
}: MarkdownEditorProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [guard] = useState(() => createEchoGuard(value));
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [opened, setOpened] = useState<Opened | null>(() =>
    loadedField ? { Field: loadedField, start: autoFocus ? "end" : null, held: null } : null,
  );
  const composing = useRef(false);
  const waiting = useRef(false);

  const textbox = () => boxRef.current?.querySelector<HTMLElement>(textboxSelector) ?? null;
  useImperativeHandle(ref, () => ({ focus: () => textbox()?.focus() }), []);

  const open = useEffectEvent(() => {
    const field = boxRef.current?.querySelector("textarea");
    if (opened || !loadedField) return;
    if (composing.current) {
      waiting.current = true;
      return;
    }
    waiting.current = false;
    const focused = field !== null && field === document.activeElement;
    setOpened({
      Field: loadedField,
      start: focused && field ? { offset: sourceOffset(field, mentions?.people) } : null,
      held:
        field && guard.current() !== ""
          ? { height: field.offsetHeight, value: guard.current() }
          : null,
    });
  });
  const [attempt, setAttempt] = useState(0);
  const tryAgain = () => setAttempt((count) => count + 1);
  useEffect(() => void markdownEditorReady().then(() => open()), [attempt]);

  const hasOwnName = label !== undefined || labelledBy !== undefined;
  useLayoutEffect(() => {
    if (!id || hasOwnName) return;
    const found = document.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(id)}"]`);
    if (!found) return;
    if (found.id === "") found.id = `${id}-label`;
    const focusText = () => {
      const target = textbox();
      if (target && !(target instanceof HTMLTextAreaElement)) target.focus();
    };
    found.addEventListener("click", focusText);
    return () => found.removeEventListener("click", focusText);
  }, [id, hasOwnName]);

  const change = (next: string) => {
    if (opened?.held) setOpened({ ...opened, held: null });
    if (next === guard.current()) return;
    guard.sent(next);
    onChange(next);
  };

  const tooLong = maxLength !== undefined && markdownLength(value) > maxLength;
  const isInvalid = invalid === true || tooLong;
  const attributes = {
    id,
    "data-name": name,
    "aria-label": label,
    "aria-labelledby": labelledBy ?? (id && label === undefined ? `${id}-label` : undefined),
    "aria-describedby": describedBy,
    "aria-invalid": flag(isInvalid),
    "aria-required": flag(required),
    "aria-readonly": flag(readOnly),
    "aria-disabled": flag(disabled),
    "aria-placeholder": placeholder || undefined,
    "aria-autocomplete": mentions ? "list" : undefined,
    tabindex: readOnly && !disabled ? "0" : undefined,
  };

  const isTypedIn = (event: KeyboardEvent) =>
    !event.nativeEvent.isComposing &&
    (event.target as HTMLElement).closest(textboxSelector) !== null;
  const submitBeforeEditor = (event: KeyboardEvent) => {
    if (!onSubmit || !isSubmitKey(event) || !isTypedIn(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!disabled && !readOnly) onSubmit(guard.current());
  };
  const escapeAfterEditor = (event: KeyboardEvent) => {
    if (!onEscape || event.key !== "Escape" || !isTypedIn(event)) return;
    event.preventDefault();
    event.stopPropagation();
    onEscape();
  };
  const isOutside = (event: FocusEvent) =>
    !(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget));

  const text = cn(sizes[size].text, "px-2.5 py-2 text-base/6 md:text-sm/6", textClassName);
  const Field = opened?.Field;
  const heldHeight = opened?.held?.value === value ? opened.held.height : undefined;
  return (
    <div
      ref={boxRef}
      data-slot="markdown-editor"
      data-variant={variant}
      data-loaded={opened ? "" : undefined}
      className={cn(
        "flex w-full max-w-full min-w-0 flex-col rounded-lg border border-input transition-colors focus-within:border-ring dark:bg-input/30",
        isInvalid &&
          "border-destructive ring-3 ring-destructive/20 focus-within:border-destructive dark:ring-destructive/40",
        disabled && "cursor-not-allowed bg-input/50 opacity-50 dark:bg-input/80",
        className,
      )}
      onKeyDownCapture={submitBeforeEditor}
      onKeyDown={escapeAfterEditor}
      onFocus={(event) => {
        if (!opened) tryAgain();
        if (isOutside(event)) onFocus?.();
      }}
      onBlur={(event) => {
        if (isOutside(event)) onBlur?.();
      }}
      onCompositionStart={() => {
        composing.current = true;
      }}
      onCompositionEnd={() => {
        composing.current = false;
        if (waiting.current) setTimeout(tryAgain);
      }}
    >
      <div
        className={cn("flex min-w-0 flex-col", sizes[size].box)}
        style={heldHeight ? { height: heldHeight } : undefined}
      >
        {Field && opened ? (
          <Field
            variant={variant}
            value={value}
            guard={guard}
            start={opened.start}
            slot={slot}
            attributes={attributes}
            placeholder={placeholder}
            disabled={disabled}
            readOnly={readOnly}
            textClassName={text}
            scrollClassName={cn(
              "h-full overflow-y-auto overscroll-contain",
              !heldHeight && sizes[size].box,
            )}
            mentions={mentions}
            onFiles={onFiles}
            onChange={change}
          />
        ) : (
          <MarkdownTextarea
            value={value}
            people={mentions?.people}
            attributes={attributes}
            placeholder={placeholder}
            disabled={disabled}
            readOnly={readOnly}
            focused={autoFocus}
            className={cn(text, sizes[size].box)}
            onChange={change}
            onFiles={onFiles}
          />
        )}
      </div>
      {variant === "full" ? (
        <div
          ref={setSlot}
          data-slot="markdown-editor-blocks"
          className="flex min-h-9 shrink-0 items-center gap-0.5 px-1 pointer-coarse:min-h-12"
        />
      ) : null}
    </div>
  );
}
