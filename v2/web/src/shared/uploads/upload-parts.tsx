import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import {
  FileIcon,
  FileImageIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  RotateCwIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";
import { useId, useRef, type ReactNode } from "react";

import { isApiError } from "@/api/errors";
import type { StoredFileMediaType } from "@/api/generated/model/storedFileMediaType";
import { problemMessage } from "@/api/problem-messages";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useFormat } from "@/shared/lib/format";
import {
  acceptAttribute,
  formatFileSize,
  normalizedExtensions,
  type UploadRules,
} from "@/shared/lib/upload";
import type { UploadEntry, UploadError } from "@/shared/uploads/use-upload-queue";

const fileIcons: Partial<Record<StoredFileMediaType, LucideIcon>> = {
  "image/jpeg": FileImageIcon,
  "image/png": FileImageIcon,
  "image/webp": FileImageIcon,
  "application/pdf": FileTextIcon,
  "text/csv": FileSpreadsheetIcon,
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": FileTextIcon,
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": FileSpreadsheetIcon,
};

export function FileTypeIcon({
  mediaType,
  className,
}: {
  mediaType: StoredFileMediaType;
  className?: string;
}) {
  const Icon = fileIcons[mediaType] ?? FileIcon;
  return <Icon aria-hidden="true" className={className} />;
}

export function useFileSize() {
  const { locale } = useFormat();
  return (bytes: number) => formatFileSize(locale, bytes);
}

export function useUploadRuleText(rules: UploadRules | undefined): string {
  const { t } = useLingui();
  const size = useFileSize();
  if (!rules) return "";
  const types = normalizedExtensions(rules.extensions)
    .map((ext) => ext.slice(1).toUpperCase())
    .join(", ");
  const max = size(rules.max_bytes);
  return t`Allowed: ${types}. Max ${max} per file.`;
}

function useUploadErrorText(rules: UploadRules | undefined) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const size = useFileSize();
  return (error: UploadError): string => {
    if ("issue" in error) {
      switch (error.issue.kind) {
        case "type":
          return t`File type not allowed`;
        case "size": {
          const max = size(error.issue.maxBytes);
          return t`Larger than ${max}`;
        }
        case "empty":
          return t`Empty file`;
        case "limit":
          return t`File limit reached`;
      }
    }
    if (isApiError(error.problem) && error.problem.status === 413 && rules) {
      const max = size(rules.max_bytes);
      return t`Larger than ${max}`;
    }
    return i18n._(problemMessage(error.problem));
  };
}

export function UploadButton({
  rules,
  label,
  icon,
  disabled,
  iconOnly = false,
  onFiles,
}: {
  rules: UploadRules;
  label: string;
  icon: ReactNode;
  disabled?: boolean;
  iconOnly?: boolean;
  onFiles: (files: File[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const ruleText = useUploadRuleText(rules);
  return (
    <>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        multiple
        data-slot="upload-input"
        accept={acceptAttribute(rules.extensions)}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const files = e.target.files ? [...e.target.files] : [];
          e.target.value = "";
          if (files.length > 0) onFiles(files);
        }}
      />
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant={iconOnly ? "ghost" : "outline"}
              size={iconOnly ? "icon-sm" : "sm"}
              className={
                iconOnly
                  ? "-ms-1.5 text-muted-foreground pointer-coarse:size-11"
                  : "pointer-coarse:h-11"
              }
              aria-label={iconOnly ? label : undefined}
              aria-disabled={disabled || undefined}
              aria-describedby={`${inputId}-rule`}
              onClick={() => {
                if (!disabled) inputRef.current?.click();
              }}
            />
          }
        >
          {icon}
          {iconOnly ? null : label}
        </TooltipTrigger>
        <TooltipContent className={iconOnly ? "grid gap-0.5 text-start" : undefined}>
          {iconOnly ? <span className="font-medium">{label}</span> : null}
          <span>{ruleText}</span>
        </TooltipContent>
      </Tooltip>
      <span id={`${inputId}-rule`} className="sr-only">
        {ruleText}
      </span>
    </>
  );
}

function retryable(problem: unknown): boolean {
  if (!isApiError(problem)) return true;
  return (
    problem.status === 0 ||
    problem.status === 408 ||
    problem.status === 429 ||
    problem.status >= 500
  );
}

function UploadEntryRow({
  entry,
  rules,
  onRetry,
  onRemove,
}: {
  entry: UploadEntry;
  rules: UploadRules | undefined;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const { t } = useLingui();
  const errorText = useUploadErrorText(rules);
  const size = useFileSize();
  const name = entry.name;
  const failed = entry.status === "failed";
  const canRetry =
    failed && entry.error !== null && "problem" in entry.error && retryable(entry.error.problem);
  const percent = entry.percent;
  return (
    <li className="grid gap-1.5 rounded-lg border p-2 text-sm" data-upload-status={entry.status}>
      <div className="flex min-w-0 items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-medium" title={name}>
          {name}
        </span>
        <span className="font-numeric shrink-0 text-xs text-muted-foreground tabular-nums">
          {size(entry.size)}
        </span>
        {canRetry ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="pointer-coarse:size-11"
            aria-label={t`Retry ${name}`}
            onClick={() => onRetry(entry.id)}
          >
            <RotateCwIcon aria-hidden="true" />
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="pointer-coarse:size-11"
          aria-label={failed ? t`Dismiss ${name}` : t`Cancel upload of ${name}`}
          onClick={() => onRemove(entry.id)}
        >
          <XIcon aria-hidden="true" />
        </Button>
      </div>
      {failed && entry.error ? (
        <p className="text-xs text-destructive">{errorText(entry.error)}</p>
      ) : entry.status === "queued" ? null : (
        <div
          role="progressbar"
          aria-label={t`Uploading ${name}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-1.5 overflow-hidden rounded-full bg-muted"
        >
          <div
            className="h-full origin-left rounded-full bg-primary transition-transform duration-200 ease-out motion-reduce:transition-none"
            style={{ transform: `scaleX(${percent / 100})` }}
          />
        </div>
      )}
    </li>
  );
}

export function UploadEntryList({
  entries,
  rules,
  onRetry,
  onRemove,
}: {
  entries: readonly UploadEntry[];
  rules: UploadRules | undefined;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const { t } = useLingui();
  if (entries.length === 0) return null;
  return (
    <ul className="grid gap-2" aria-label={t`Uploads`} data-slot="upload-queue">
      {entries.map((entry) => (
        <UploadEntryRow
          key={entry.id}
          entry={entry}
          rules={rules}
          onRetry={onRetry}
          onRemove={onRemove}
        />
      ))}
    </ul>
  );
}
