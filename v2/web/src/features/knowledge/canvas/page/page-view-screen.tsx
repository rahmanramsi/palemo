import { useLingui } from "@lingui/react/macro";
import { ArrowLeftIcon, ZoomInIcon, ZoomOutIcon } from "lucide-react";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { CanvasDocumentView, type CanvasHandle } from "@/features/knowledge/canvas/canvas-document";
import type { CanvasEditorInstance } from "@/features/knowledge/canvas/editor-library";
import { SCROLLER_ID } from "@/features/knowledge/canvas/editor-options";
import type { ShownContent } from "@/features/knowledge/canvas/page/desktop-document";
import { useDocumentLinks } from "@/features/knowledge/canvas/page/document-links";
import { useDraftWatermark } from "@/features/knowledge/canvas/page/draft-watermark";
import {
  markEdges,
  marksInEditor,
  type PageMark,
} from "@/features/knowledge/canvas/page/page-position";
import { usePinchZoom } from "@/features/knowledge/canvas/page/use-pinch-zoom";
import { DocumentPageSkeleton } from "@/features/knowledge/components/document-skeleton";
import {
  READING_LINE,
  readingPositionAt,
  readingScrollDelta,
  type ReadingPosition,
} from "@/features/knowledge/phone/reading-position";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus } from "@/shared/async/skeletons";
import { lazyWithRetry } from "@/shared/lib/lazy";

const DocumentFallback = lazyWithRetry(
  () => import("@/features/knowledge/canvas/page/document-fallback"),
);

const LARGEST_ZOOM = 4;
const ZOOM_STEP = 1.5;

function scrollerIn(container: HTMLElement | null): HTMLElement | null {
  return container?.querySelector<HTMLElement>(`#${SCROLLER_ID}`) ?? null;
}

export function PageViewScreen({
  title,
  draft,
  content,
  banner,
  start,
  onMove,
  onClose,
  onDownload,
  openInApp,
}: {
  title: string;
  draft: boolean;
  content: ShownContent;
  banner: ReactNode;
  start: ReadingPosition | null;
  onMove: (position: ReadingPosition | null) => void;
  onClose: () => void;
  onDownload: (() => void) | undefined;
  openInApp: (path: string) => void;
}) {
  const { t } = useLingui();
  const container = useRef<HTMLElement>(null);
  const handle = useRef<CanvasHandle>(null);
  const [editor, setEditor] = useState<CanvasEditorInstance | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [zoom, setZoom] = useState(1);
  const [zoomedScale, setZoomedScale] = useState(1);
  const fitted = useRef(1);
  const marks = useRef<PageMark[]>([]);
  const measuredAt = useRef(0);
  const seeking = useRef(start !== null);
  const [opening] = useState(start);
  const waiting = useRef<number | null>(null);
  useDraftWatermark(editor, draft);
  useDocumentLinks({
    container,
    editor: () => handle.current?.editor() ?? null,
    editing: false,
    openInApp,
  });

  const measure = () => {
    const current = handle.current?.editor();
    if (!current || !content.reading) return;
    marks.current = marksInEditor(current, content.reading.blocks);
    measuredAt.current = current.command.getOptions().scale;
  };

  const report = () => {
    if (seeking.current) return;
    const scroller = scrollerIn(container.current);
    if (handle.current?.editor()?.command.getOptions().scale !== measuredAt.current) measure();
    if (!scroller || marks.current.length === 0) return;
    const line = scroller.getBoundingClientRect().top + READING_LINE;
    onMove(readingPositionAt(marks.current, markEdges(scroller, marks.current), line));
  };

  const onScroll = () => {
    waiting.current ??= requestAnimationFrame(() => {
      waiting.current = null;
      report();
    });
  };

  useEffect(
    () => () => {
      if (waiting.current !== null) cancelAnimationFrame(waiting.current);
    },
    [],
  );

  const seek = () => {
    if (!seeking.current || !opening) return;
    measure();
    const scroller = scrollerIn(container.current);
    const last = marks.current.at(-1);
    if (!scroller || !last) return;
    const edges = markEdges(scroller, marks.current);
    const line = scroller.getBoundingClientRect().top + READING_LINE;
    const wanted = scroller.scrollTop + readingScrollDelta(marks.current, edges, opening, line);
    if (last.block < opening.block) return;
    scroller.scrollTop = wanted;
    const reached = wanted <= scroller.scrollHeight - scroller.clientHeight;
    if (reached) seeking.current = false;
  };

  const onReady = (next: CanvasEditorInstance) => {
    setEditor(next);
    next.eventBus.on("pageSizeChange", () => {
      measuredAt.current = 0;
      if (seeking.current) requestAnimationFrame(seek);
    });
    requestAnimationFrame(() => {
      measure();
      seek();
    });
  };

  const zoomTo = (wanted: number, around?: { x: number; y: number }) => {
    const next = Math.min(LARGEST_ZOOM, Math.max(1, wanted));
    const current = handle.current?.editor();
    const scroller = scrollerIn(container.current);
    if (next === zoom || !current || !scroller) return;
    const box = scroller.getBoundingClientRect();
    const x = (around?.x ?? box.left + box.width / 2) - box.left;
    const y = (around?.y ?? box.top + READING_LINE) - box.top;
    const left = scroller.scrollLeft + x;
    const top = scroller.scrollTop + y;
    const ratio = next / zoom;
    if (zoom === 1) fitted.current = current.command.getOptions().scale;
    const scale = Math.round(fitted.current * next * 100) / 100;
    current.command.executePageScale(scale);
    setZoomedScale(scale);
    setZoom(next);
    requestAnimationFrame(() => {
      measure();
      scroller.scrollLeft = left * ratio - x;
      scroller.scrollTop = top * ratio - y;
    });
  };
  usePinchZoom(container, (ratio, middle) => zoomTo(zoom * ratio, middle));

  let body: ReactNode;
  if (failure !== null || (content.error && content.reading)) {
    body = (
      <Suspense fallback={<DocumentPageSkeleton />}>
        <DocumentFallback
          failure={failure ?? content.error}
          reading={content.reading}
          onRetry={() => {
            setFailure(null);
            if (content.error) content.retry();
          }}
          onDownload={onDownload}
        />
      </Suspense>
    );
  } else if (content.error) {
    body = (
      <ErrorState
        title={t`Document couldn’t be loaded`}
        error={content.error}
        onRetry={content.retry}
        className="h-full content-center"
      />
    );
  } else if (!content.document) {
    body = (
      <>
        <DocumentPageSkeleton />
        <LoadingStatus />
      </>
    );
  } else {
    body = (
      <CanvasDocumentView
        key={content.key}
        ref={handle}
        document={content.document}
        mediaBase={content.mediaBase}
        editing={false}
        zoom={zoom === 1 ? "fit" : zoomedScale}
        label={t`Document`}
        onReady={onReady}
        onFailed={setFailure}
        onPicture={() => {}}
        onScroll={onScroll}
      />
    );
  }

  return (
    <div
      data-slot="page-view"
      className="flex h-full flex-col pt-[env(safe-area-inset-top,0px)] pr-[env(safe-area-inset-right,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)]"
    >
      <header className="flex h-14 shrink-0 items-center gap-1 border-b px-2">
        <Button type="button" variant="ghost" size="icon" aria-label={t`Back`} onClick={onClose}>
          <ArrowLeftIcon aria-hidden="true" />
        </Button>
        <h1
          title={title}
          className="min-w-0 flex-1 truncate px-1 font-heading text-base font-semibold"
        >
          {title}
        </h1>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t`Zoom out`}
          aria-disabled={zoom <= 1 || undefined}
          onClick={() => zoomTo(zoom / ZOOM_STEP)}
        >
          <ZoomOutIcon aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t`Zoom in`}
          aria-disabled={zoom >= LARGEST_ZOOM || undefined}
          onClick={() => zoomTo(zoom * ZOOM_STEP)}
        >
          <ZoomInIcon aria-hidden="true" />
        </Button>
      </header>
      {banner}
      <main
        ref={container}
        aria-label={title}
        onPointerDown={() => {
          seeking.current = false;
        }}
        onWheel={() => {
          seeking.current = false;
        }}
        className="relative flex min-h-0 flex-1 touch-pan-x touch-pan-y flex-col"
      >
        {body}
      </main>
    </div>
  );
}
