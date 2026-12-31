import type { Editor } from "@tiptap/core";
import { useLingui } from "@lingui/react/macro";
import { ArrowLeftIcon, PlusIcon, Redo2Icon, Undo2Icon } from "lucide-react";
import { useSyncExternalStore, type ReactNode } from "react";

import { ShellLink, type ShellLinkTarget } from "@/app/shell/shell-link";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { NotSaved, type SaveStatus } from "@/features/knowledge/document/save-state";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";
import type { DetailCrumb } from "@/shared/detail/crumb";

export type Drawer = "format" | "insert";

const iconClass = "size-11 shrink-0";
const toggleClass = "size-11 shrink-0 text-base aria-pressed:bg-primary/15";

function useCan(editor: Editor | null, what: "undo" | "redo"): boolean {
  return useSyncExternalStore(
    (onChange) => {
      editor?.on("transaction", onChange);
      return () => {
        editor?.off("transaction", onChange);
      };
    },
    () => editor !== null && !editor.isDestroyed && editor.can()[what](),
  );
}

export function PhoneReadingHeader({
  title,
  draft,
  crumb,
  onEdit,
  menu,
}: {
  title: string;
  draft: boolean;
  crumb: DetailCrumb | undefined;
  onEdit: (() => void) | undefined;
  menu: ReactNode;
}) {
  const { t } = useLingui();
  return (
    <header className="flex h-[calc(3.5rem+env(safe-area-inset-top))] shrink-0 items-center gap-1 border-b px-1.5 pt-[env(safe-area-inset-top)]">
      {crumb ? (
        <ShellLink
          fromPage
          link={crumb.link as ShellLinkTarget}
          onClick={crumb.onClick}
          aria-label={crumb.label}
          className={buttonVariants({ variant: "ghost", size: "icon", className: iconClass })}
        >
          <ArrowLeftIcon aria-hidden="true" className="size-5 rtl:-scale-x-100" />
        </ShellLink>
      ) : null}
      <h1
        id={PAGE_HEADING_ID}
        tabIndex={-1}
        className="line-clamp-2 min-w-0 flex-1 text-[0.9375rem] leading-tight font-medium [overflow-wrap:anywhere] outline-none"
      >
        {title}
      </h1>
      {draft ? <Badge variant="outline">{t`Draft`}</Badge> : null}
      {onEdit ? (
        <Button type="button" variant="outline" className="h-11" onClick={onEdit}>
          {t`Edit`}
        </Button>
      ) : null}
      {menu}
    </header>
  );
}

export function PhoneEditingHeader({
  editor,
  heading,
  titleField,
  draft,
  drawer,
  status,
  onDone,
  onDrawer,
  onRetry,
  menu,
}: {
  editor: Editor | null;
  heading: string;
  titleField: ReactNode;
  draft: boolean;
  drawer: Drawer | null;
  status: SaveStatus;
  onDone: () => void;
  onDrawer: (drawer: Drawer) => void;
  onRetry: () => void;
  menu: ReactNode;
}) {
  const { t } = useLingui();
  const canUndo = useCan(editor, "undo");
  const canRedo = useCan(editor, "redo");
  const keepFocus = (event: { preventDefault: () => void }) => event.preventDefault();
  return (
    <header className="shrink-0 border-b pt-[env(safe-area-inset-top)]">
      <h1 id={PAGE_HEADING_ID} tabIndex={-1} className="sr-only">
        {heading}
      </h1>
      <div className="flex h-14 items-center px-1.5">
        <Button
          type="button"
          variant="ghost"
          className="me-auto h-11 px-3 text-base text-mark"
          onClick={onDone}
        >
          {t`Done`}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t`Undo`}
          className={iconClass}
          disabled={!canUndo}
          onMouseDown={keepFocus}
          onClick={() => editor?.commands.undo()}
        >
          <Undo2Icon aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t`Redo`}
          className={iconClass}
          disabled={!canRedo}
          onMouseDown={keepFocus}
          onClick={() => editor?.commands.redo()}
        >
          <Redo2Icon aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t`Format`}
          aria-pressed={drawer === "format"}
          className={toggleClass}
          onMouseDown={keepFocus}
          onClick={() => onDrawer("format")}
        >
          Aa
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t`Insert`}
          aria-pressed={drawer === "insert"}
          className={toggleClass}
          onMouseDown={keepFocus}
          onClick={() => onDrawer("insert")}
        >
          <PlusIcon aria-hidden="true" className="size-5" />
        </Button>
        {menu}
      </div>
      <div className="flex min-h-11 items-center gap-2 px-4 pb-1">
        {titleField}
        {draft ? <Badge variant="outline">{t`Draft`}</Badge> : null}
        {status === "failed" ? (
          <NotSaved onRetry={onRetry} className="-me-2 h-11" />
        ) : (
          <span className="min-w-16 text-end text-[0.8125rem] whitespace-nowrap text-muted-foreground">
            {status === "saving" ? t`Saving…` : status === "saved" ? t`Saved` : null}
          </span>
        )}
      </div>
    </header>
  );
}
