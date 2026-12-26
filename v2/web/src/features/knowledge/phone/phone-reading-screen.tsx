import { useLingui } from "@lingui/react/macro";
import { ArrowLeftIcon, FileTextIcon, ListIcon, Share2Icon } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

import type { KnowledgeReading as KnowledgeReadingData } from "@/api/generated/model/knowledgeReading";
import { Button } from "@/components/ui/button";
import {
  documentOutline,
  KnowledgeReading,
} from "@/features/knowledge/components/knowledge-reading";
import { ContentsSheet } from "@/features/knowledge/phone/contents-sheet";
import { PhoneMenu } from "@/features/knowledge/phone/phone-menu";
import {
  READING_LINE,
  useReadingPosition,
  type ReadingPosition,
} from "@/features/knowledge/phone/reading-position";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonText } from "@/shared/async/skeletons";
import type { DetailAction } from "@/shared/detail/detail-actions";

export const HEADINGS_FOR_CONTENTS = 3;
const SKELETON_WIDTHS = ["62%", "100%", "94%", "97%", "58%", "100%", "91%", "72%"];

export type PhoneReadingContent =
  | { kind: "loading" }
  | { kind: "error"; title: string; error: unknown; onRetry: () => void }
  | { kind: "reading"; reading: KnowledgeReadingData | null };

export type PhoneReadingScreenProps = {
  title: string;
  draft: boolean;
  content: PhoneReadingContent;
  actions: readonly DetailAction[];
  banner?: ReactNode;
  initialPosition?: ReadingPosition | null | undefined;
  onBack: () => void;
  onEdit?: ((position: ReadingPosition | null) => void) | undefined;
  onPageView?: ((position: ReadingPosition | null) => void) | undefined;
  onShare?: (() => void) | undefined;
  onDownload?: (() => void) | undefined;
};

export function DraftMark() {
  const { t } = useLingui();
  return (
    <div
      aria-hidden="true"
      data-slot="draft-mark"
      data-text={t`DRAFT`}
      className="pointer-events-none absolute inset-0 grid place-items-center overflow-hidden font-heading text-[length:min(28vw,28vh)] font-semibold tracking-widest text-foreground/5 select-none before:-rotate-30 before:content-[attr(data-text)]"
    />
  );
}

function OtherWays({
  label,
  onPageView,
  onDownload,
}: {
  label: string;
  onPageView?: (() => void) | undefined;
  onDownload?: (() => void) | undefined;
}) {
  const { t } = useLingui();
  return (
    <div data-slot="reading-incomplete" className="grid gap-3 text-sm text-muted-foreground">
      <p>{label}</p>
      <div className="flex flex-wrap gap-2">
        {onPageView ? (
          <Button type="button" variant="outline" onClick={onPageView}>
            {t`Page view`}
          </Button>
        ) : null}
        {onDownload ? (
          <Button type="button" variant="ghost" onClick={onDownload}>
            {t`Download DOCX`}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function ReadingSkeleton() {
  return (
    <div className="grid gap-2 text-base leading-relaxed">
      {SKELETON_WIDTHS.map((width, i) => (
        <SkeletonText key={i} width={width} />
      ))}
      <LoadingStatus />
    </div>
  );
}

function Body({
  content,
  onPageView,
  onDownload,
}: {
  content: PhoneReadingContent;
  onPageView?: (() => void) | undefined;
  onDownload?: (() => void) | undefined;
}) {
  const { t } = useLingui();
  switch (content.kind) {
    case "loading":
      return <ReadingSkeleton />;
    case "error":
      return <ErrorState title={content.title} error={content.error} onRetry={content.onRetry} />;
    case "reading": {
      const ways = { onPageView, onDownload };
      if (!content.reading) return <OtherWays label={t`Preview unavailable`} {...ways} />;
      const { blocks, truncated } = content.reading;
      return (
        <>
          {blocks.length > 0 || !truncated ? <KnowledgeReading blocks={blocks} compact /> : null}
          {truncated ? <OtherWays label={t`Preview shortened`} {...ways} /> : null}
        </>
      );
    }
  }
}

export function PhoneReadingScreen({
  title,
  draft,
  content,
  actions,
  banner,
  initialPosition,
  onBack,
  onEdit,
  onPageView,
  onShare,
  onDownload,
}: PhoneReadingScreenProps) {
  const { t } = useLingui();
  const { scrollerRef, read, restore } = useReadingPosition();
  const [contentsOpen, setContentsOpen] = useState(false);
  const menuRef = useRef<HTMLButtonElement>(null);
  const focusAfterContents = useRef<HTMLElement>(null);
  const [startPosition] = useState(initialPosition ?? null);
  const settled = content.kind === "reading";

  useLayoutEffect(() => {
    if (settled && startPosition) return restore(startPosition);
    return undefined;
  }, [settled, startPosition, restore]);

  const outline =
    content.kind === "reading" && content.reading ? documentOutline(content.reading.blocks) : [];
  const pageView = onPageView ? () => onPageView(read()) : undefined;

  const goToHeading = (id: string) => {
    const scroller = scrollerRef.current;
    const heading = document.getElementById(id);
    if (scroller && heading) {
      const line = scroller.getBoundingClientRect().top + READING_LINE;
      scroller.scrollTop += heading.getBoundingClientRect().top - line;
      focusAfterContents.current = heading;
    }
    setContentsOpen(false);
  };

  const openContents = () => {
    focusAfterContents.current = menuRef.current;
    setContentsOpen(true);
  };

  const menu: DetailAction[] = [
    ...(outline.length >= HEADINGS_FOR_CONTENTS
      ? [{ id: "contents", label: t`Contents`, icon: ListIcon, onSelect: openContents }]
      : []),
    ...(pageView
      ? [{ id: "page-view", label: t`Page view`, icon: FileTextIcon, onSelect: pageView }]
      : []),
    ...(onShare ? [{ id: "share", label: t`Share`, icon: Share2Icon, onSelect: onShare }] : []),
    ...actions,
  ];

  return (
    <div
      data-slot="phone-reading"
      className="fixed inset-0 flex h-dvh flex-col overflow-hidden bg-background pt-[env(safe-area-inset-top,0px)] pr-[env(safe-area-inset-right,0px)] pl-[env(safe-area-inset-left,0px)]"
    >
      <header
        data-slot="phone-reading-bar"
        className="flex h-14 shrink-0 items-center gap-1 border-b px-2"
      >
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t`Back`}
          aria-keyshortcuts="Escape"
          onClick={onBack}
        >
          <ArrowLeftIcon aria-hidden="true" />
        </Button>
        <h1
          title={title}
          className="min-w-0 flex-1 truncate px-1 font-heading text-base font-semibold"
        >
          {title}
        </h1>
        {draft ? <span className="sr-only">{t`Draft`}</span> : null}
        {onEdit ? (
          <Button type="button" variant="outline" onClick={() => onEdit(read())}>
            {t`Edit`}
          </Button>
        ) : null}
        <PhoneMenu actions={menu} triggerRef={menuRef} />
      </header>
      {banner}
      <div className="relative min-h-0 flex-1">
        {draft ? <DraftMark /> : null}
        <main
          ref={scrollerRef}
          tabIndex={0}
          aria-label={t`Document`}
          className="relative h-full overflow-x-hidden overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        >
          <article className="mx-auto grid max-w-[72ch] min-w-0 grid-cols-1 content-start gap-6 px-4 pt-4 pb-[calc(3rem+env(safe-area-inset-bottom,0px))]">
            <Body content={content} onPageView={pageView} onDownload={onDownload} />
          </article>
        </main>
      </div>
      {outline.length >= HEADINGS_FOR_CONTENTS ? (
        <ContentsSheet
          title={title}
          outline={outline}
          open={contentsOpen}
          finalFocus={focusAfterContents}
          onClose={() => setContentsOpen(false)}
          onSelect={goToHeading}
        />
      ) : null}
    </div>
  );
}

export default PhoneReadingScreen;
