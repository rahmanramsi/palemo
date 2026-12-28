import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import {
  ArrowLeftIcon,
  CloudAlertIcon,
  CloudCheckIcon,
  EyeIcon,
  LoaderCircleIcon,
  PencilIcon,
  Share2Icon,
} from "lucide-react";
import { useState, type KeyboardEvent } from "react";

import { problemMessage } from "@/api/problem-messages";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { SaveState } from "@/features/knowledge/editor/use-document-session";
import { TITLE_MAX } from "@/features/knowledge/schemas";

export function SaveStatus({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  let content = null;
  if (state.kind === "pending" || state.kind === "saving") {
    content = (
      <>
        <LoaderCircleIcon aria-hidden="true" className="size-4 motion-safe:animate-spin" />
        <span>{t`Saving…`}</span>
      </>
    );
  } else if (state.kind === "saved") {
    content = (
      <>
        <CloudCheckIcon aria-hidden="true" className="size-4" />
        <span>{t`Saved`}</span>
      </>
    );
  } else if (state.kind === "failed") {
    content = (
      <>
        <CloudAlertIcon aria-hidden="true" className="size-4 text-destructive" />
        <span className="text-destructive" title={i18n._(problemMessage(state.error))}>
          {t`Not saved`}
        </span>
        <Button
          type="button"
          variant="link"
          size="sm"
          className="h-auto p-0 pointer-coarse:min-h-11"
          onClick={onRetry}
        >
          {t`Retry`}
        </Button>
      </>
    );
  }
  return (
    <span
      role="status"
      aria-live="polite"
      data-slot="save-status"
      data-state={state.kind}
      className="flex min-w-0 shrink-0 items-center gap-1.5 text-sm whitespace-nowrap text-muted-foreground"
    >
      {content}
    </span>
  );
}

export function TitleInput({
  title,
  onRename,
}: {
  title: string;
  onRename: (next: string) => Promise<boolean>;
}) {
  const { t } = useLingui();
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? title;
  const commit = () => {
    if (draft === null) return;
    const next = draft.trim();
    if (!next || next === title) {
      setDraft(null);
      return;
    }
    void onRename(next).then((ok) => {
      if (ok) setDraft(null);
    });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setDraft(null);
      requestAnimationFrame(() => event.currentTarget?.blur());
    }
  };
  return (
    <input
      type="text"
      aria-label={t`Title`}
      autoComplete="off"
      spellCheck
      maxLength={TITLE_MAX}
      value={value}
      title={value}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={onKeyDown}
      className="h-9 min-w-0 flex-1 truncate rounded-md border border-transparent bg-transparent px-2 font-heading text-base font-semibold outline-none hover:border-input focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11"
    />
  );
}

export function ShareButton({ onShare }: { onShare: () => void }) {
  const { t } = useLingui();
  return (
    <Button type="button" className="shrink-0" onClick={onShare}>
      <Share2Icon aria-hidden="true" data-icon="inline-start" />
      {t`Share`}
    </Button>
  );
}

export function BackButton({ onBack }: { onBack: () => void }) {
  const { t } = useLingui();
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={t`Back`}
      aria-keyshortcuts="Escape"
      className="shrink-0 pointer-coarse:size-11"
      onClick={onBack}
    >
      <ArrowLeftIcon aria-hidden="true" />
    </Button>
  );
}

export function ViewingBadge() {
  const { t } = useLingui();
  return (
    <Badge variant="secondary" data-slot="document-mode" className="shrink-0">
      <EyeIcon aria-hidden="true" />
      {t`Viewing`}
    </Badge>
  );
}

export function EditButton({ onEdit }: { onEdit: () => void }) {
  const { t } = useLingui();
  return (
    <Button type="button" variant="outline" className="shrink-0" onClick={onEdit}>
      <PencilIcon aria-hidden="true" data-icon="inline-start" />
      {t`Edit`}
    </Button>
  );
}
