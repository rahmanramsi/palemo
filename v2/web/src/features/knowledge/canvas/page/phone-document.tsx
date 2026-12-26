import { useLingui } from "@lingui/react/macro";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { Suspense, useRef, useState } from "react";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { DocumentScreenProps } from "@/features/knowledge/canvas/page/desktop-document";
import { PageViewScreen } from "@/features/knowledge/canvas/page/page-view-screen";
import {
  phoneEditor as PhoneEditor,
  type PhoneEditorProps,
} from "@/features/knowledge/canvas/page/phone-editor";
import type { SaveOutcome } from "@/features/knowledge/canvas/phone-editing/use-phone-editing";
import { DocumentPageSkeleton } from "@/features/knowledge/components/document-skeleton";
import {
  PhoneReadingScreen,
  type PhoneReadingContent,
} from "@/features/knowledge/phone/phone-reading-screen";
import type { ReadingPosition } from "@/features/knowledge/phone/reading-position";
import { knowledgeDocumentRoute } from "@/features/knowledge/queries";
import { LoadingStatus } from "@/shared/async/skeletons";

type Editing = Pick<
  PhoneEditorProps,
  | "ref"
  | "caret"
  | "inert"
  | "saveState"
  | "onChange"
  | "onRename"
  | "onRetrySave"
  | "onEditor"
  | "onFinish"
> & {
  onStop: () => void;
  save: () => Promise<SaveOutcome>;
  carryOver: () => boolean;
};

const NO_TEXT = { blocks: [], truncated: false };

export function PhoneDocument({
  item,
  title,
  draft,
  content,
  actions,
  banner,
  readingError,
  readingPending,
  onRetryReading,
  onEdit,
  editing,
  onBack,
  onShare,
  onDownload,
  openInApp,
}: DocumentScreenProps & {
  item: KnowledgeDetail;
  readingError: unknown;
  readingPending: boolean;
  onRetryReading: () => void;
  onEdit: (() => Promise<void>) | undefined;
  editing: Editing | null;
}) {
  const { t } = useLingui();
  const router = useRouter();
  const navigate = useNavigate();
  const search = knowledgeDocumentRoute.useSearch();
  const [position, setPosition] = useState<ReadingPosition | null>(null);
  const [pagesOverText, setPagesOverText] = useState(false);
  const openedPagesHere = useRef(false);

  const openPages = (at: ReadingPosition | null) => {
    setPosition(at);
    openedPagesHere.current = true;
    void navigate({
      to: "/knowledge/$id",
      params: { id: item.id },
      search: { ...search, view: "pages" },
    });
  };
  const closePages = () => {
    const { view: _pages, ...rest } = search;
    if (openedPagesHere.current) router.history.back();
    else {
      void navigate({
        to: "/knowledge/$id",
        params: { id: item.id },
        search: rest,
        replace: true,
      });
    }
    openedPagesHere.current = false;
  };

  const closePagesOverText = () => setPagesOverText(false);

  if (search.view === "pages" || (editing && pagesOverText)) {
    return (
      <PageViewScreen
        title={title}
        draft={draft}
        content={content}
        banner={banner}
        start={position}
        onMove={setPosition}
        onClose={search.view === "pages" ? closePages : closePagesOverText}
        onDownload={onDownload}
        openInApp={openInApp}
      />
    );
  }

  if (editing) {
    const { onStop, save, carryOver, ...props } = editing;
    return (
      <Suspense
        fallback={
          <>
            <DocumentPageSkeleton />
            <LoadingStatus />
          </>
        }
      >
        <PhoneEditor
          {...props}
          item={item}
          title={title}
          draft={draft}
          content={content}
          actions={actions}
          start={position}
          onDone={(at) => {
            setPosition(at);
            onStop();
          }}
          onPageView={(at) => {
            void save().then((outcome) => {
              if (outcome === "asked" || !carryOver()) return;
              if (outcome === "saved") openPages(at);
              else {
                setPosition(at);
                setPagesOverText(true);
              }
            });
          }}
          onShare={onShare}
          onDownload={onDownload}
          openInApp={openInApp}
        />
      </Suspense>
    );
  }

  let shown: PhoneReadingContent;
  if (readingError) {
    shown = {
      kind: "error",
      title: t`Version couldn’t be loaded`,
      error: readingError,
      onRetry: onRetryReading,
    };
  } else if (readingPending) shown = { kind: "loading" };
  else shown = { kind: "reading", reading: content.isNew ? NO_TEXT : content.reading };

  return (
    <PhoneReadingScreen
      title={title}
      draft={draft}
      content={shown}
      actions={actions}
      banner={banner}
      initialPosition={position}
      onBack={onBack}
      onEdit={
        onEdit
          ? (at) => {
              setPosition(at);
              void onEdit();
            }
          : undefined
      }
      onPageView={content.isNew ? undefined : openPages}
      onShare={onShare}
      onDownload={onDownload}
    />
  );
}
