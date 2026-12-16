import { useLingui } from "@lingui/react/macro";
import {
  ArrowLeftIcon,
  CloudAlertIcon,
  CloudCheckIcon,
  EyeIcon,
  LinkIcon,
  LoaderCircleIcon,
  PencilIcon,
  Redo2Icon,
  Share2Icon,
  Undo2Icon,
} from "lucide-react";
import { useState, type KeyboardEvent } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { SaveState } from "@/features/knowledge/editor/use-document-session";
import { TITLE_MAX } from "@/features/knowledge/schemas";
import { DetailOverflowMenu, type DetailAction } from "@/shared/detail/detail-actions";

export function SaveStatus({
  state,
  onRetry,
  compact = false,
}: {
  state: SaveState;
  onRetry: () => void;
  compact?: boolean;
}) {
  const { t } = useLingui();
  const quietLabel = compact ? "sr-only" : undefined;
  let content = null;
  if (state.kind === "pending" || state.kind === "saving") {
    content = (
      <>
        <LoaderCircleIcon aria-hidden="true" className="size-4 motion-safe:animate-spin" />
        <span className={quietLabel}>{t`Saving…`}</span>
      </>
    );
  } else if (state.kind === "saved") {
    content = (
      <>
        <CloudCheckIcon aria-hidden="true" className="size-4" />
        <span className={quietLabel}>{t`Saved`}</span>
      </>
    );
  } else if (state.kind === "failed") {
    content = (
      <>
        <CloudAlertIcon aria-hidden="true" className="size-4 text-destructive" />
        <span className="text-destructive">{t`Not saved`}</span>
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

function TitleInput({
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

function ShareButton({ compact, onShare }: { compact: boolean; onShare: () => void }) {
  const { t } = useLingui();
  if (compact) {
    return (
      <Button
        type="button"
        size="icon"
        aria-label={t`Share`}
        className="shrink-0 pointer-coarse:size-11"
        onClick={onShare}
      >
        <Share2Icon aria-hidden="true" />
      </Button>
    );
  }
  return (
    <Button type="button" className="shrink-0" onClick={onShare}>
      <Share2Icon aria-hidden="true" data-icon="inline-start" />
      {t`Share`}
    </Button>
  );
}

function BackButton({ onBack }: { onBack: () => void }) {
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

const barClass =
  "flex h-14 shrink-0 items-center gap-1 border-b bg-background px-2 sm:gap-2 sm:px-3";

export function ViewerTopBar({
  title,
  draft,
  compact,
  actions,
  onBack,
  onEdit,
  onShare,
}: {
  title: string;
  draft: boolean;
  compact: boolean;
  actions: readonly DetailAction[];
  onBack: () => void;
  onEdit?: (() => void) | undefined;
  onShare?: (() => void) | undefined;
}) {
  const { t } = useLingui();
  return (
    <header data-slot="editor-top-bar" data-mode="viewing" className={barClass}>
      <BackButton onBack={onBack} />
      <h1
        title={title}
        className="min-w-0 flex-1 truncate px-2 font-heading text-base font-semibold"
      >
        {title}
      </h1>
      {draft && !compact ? <Badge variant="outline">{t`Draft`}</Badge> : null}
      <Badge variant="secondary" data-slot="document-mode" className="shrink-0">
        <EyeIcon aria-hidden="true" />
        <span className={compact ? "sr-only" : undefined}>{t`Viewing`}</span>
      </Badge>
      {onEdit ? (
        compact ? (
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={t`Edit`}
            className="shrink-0 pointer-coarse:size-11"
            onClick={onEdit}
          >
            <PencilIcon aria-hidden="true" />
          </Button>
        ) : (
          <Button type="button" variant="outline" className="shrink-0" onClick={onEdit}>
            <PencilIcon aria-hidden="true" data-icon="inline-start" />
            {t`Edit`}
          </Button>
        )
      ) : null}
      {onShare ? <ShareButton compact={compact} onShare={onShare} /> : null}
      <DetailOverflowMenu actions={actions} variant="ghost" />
    </header>
  );
}

export function EditorTopBar({
  title,
  draft,
  state,
  compact,
  actions,
  onBack,
  onRename,
  onRetry,
  onShare,
  onUndo,
  onRedo,
  onLink,
}: {
  title: string;
  draft: boolean;
  state: SaveState;
  compact: boolean;
  actions: readonly DetailAction[];
  onBack: () => void;
  onRename: (next: string) => Promise<boolean>;
  onRetry: () => void;
  onShare?: (() => void) | undefined;
  onUndo: () => void;
  onRedo: () => void;
  onLink?: (() => void) | undefined;
}) {
  const { t } = useLingui();
  return (
    <header data-slot="editor-top-bar" data-mode="editing" className={barClass}>
      <BackButton onBack={onBack} />
      <TitleInput key={title} title={title} onRename={onRename} />
      {draft && !compact ? <Badge variant="outline">{t`Draft`}</Badge> : null}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t`Undo`}
        aria-keyshortcuts="Control+Z Meta+Z"
        className="shrink-0 pointer-coarse:size-11"
        onClick={onUndo}
      >
        <Undo2Icon aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t`Redo`}
        aria-keyshortcuts="Control+Y Meta+Shift+Z"
        className="shrink-0 pointer-coarse:size-11"
        onClick={onRedo}
      >
        <Redo2Icon aria-hidden="true" />
      </Button>
      {onLink ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t`Link to work`}
                aria-keyshortcuts="Control+K Meta+K"
                className="shrink-0 pointer-coarse:size-11"
                onClick={onLink}
              />
            }
          >
            <LinkIcon aria-hidden="true" />
          </TooltipTrigger>
          <TooltipContent className="block max-w-64">
            <span className="block font-medium">{t`Link to work (Ctrl+K)`}</span>
            <span className="block">{t`Removing the link from the text keeps it in Used in. Manage links in ⋯ › Link to work.`}</span>
          </TooltipContent>
        </Tooltip>
      ) : null}
      <SaveStatus state={state} onRetry={onRetry} compact={compact} />
      {onShare ? <ShareButton compact={compact} onShare={onShare} /> : null}
      <DetailOverflowMenu actions={actions} variant="ghost" />
    </header>
  );
}
