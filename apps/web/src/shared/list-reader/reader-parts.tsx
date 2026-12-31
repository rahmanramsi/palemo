import { useLingui } from "@lingui/react/macro";
import { ArrowLeftIcon, ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { useLayoutEffect, useRef, type ComponentProps, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { ErrorState } from "@/shared/async/error-state";
import { EmptyState } from "@/shared/async/empty-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { isUnavailableError } from "@/shared/detail/detail-nav";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { useReader } from "@/shared/list-reader/context";

const paneInsetClass = "px-8 @max-[45rem]/reader:px-6 max-md:px-4";
const stepClass =
  "text-muted-foreground aria-disabled:pointer-events-none aria-disabled:opacity-35 pointer-coarse:size-11";

export function ReaderHeader({ children }: { children?: ReactNode }) {
  const { t } = useLingui();
  const format = useFormat();
  const reader = useReader();
  const { position, canStep, step, listLabel } = reader ?? {};
  const partText = position ? format.number(position.index + 1) : "";
  const wholeText = position ? format.number(position.total) : "";
  return (
    <header
      data-slot="reader-header"
      className="flex h-14 flex-none items-center gap-2.5 ps-8 pe-4 @max-[45rem]/reader:ps-6 max-md:box-content max-md:gap-1.5 max-md:border-b max-md:ps-4 max-md:pe-1.5 max-md:pt-[env(safe-area-inset-top,0px)]"
    >
      {reader?.single ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="-ms-3"
          aria-label={t`Back to ${listLabel}`}
          onClick={reader.close}
        >
          <ArrowLeftIcon aria-hidden="true" className="size-4.75 rtl:-scale-x-100" />
        </Button>
      ) : null}
      <div
        className={cn(
          "flex min-w-0 flex-1 items-center gap-1",
          reader && !reader.single && "-ms-3",
        )}
      >
        {children}
      </div>
      {reader && canStep && step ? (
        <div className="flex flex-none items-center gap-0.5 text-[0.8125rem] text-muted-foreground tabular-nums max-md:gap-0">
          {position ? (
            <span className="me-2 whitespace-nowrap max-md:me-0 max-[22.4375rem]:hidden">
              {t`${partText} of ${wholeText}`}
            </span>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            data-reader-step="previous"
            aria-label={t`Previous`}
            aria-disabled={!canStep.previous || undefined}
            className={stepClass}
            onClick={() => step(-1)}
          >
            <ChevronUpIcon aria-hidden="true" className="size-4.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            data-reader-step="next"
            aria-label={t`Next`}
            aria-disabled={!canStep.next || undefined}
            className={stepClass}
            onClick={() => step(1)}
          >
            <ChevronDownIcon aria-hidden="true" className="size-4.5" />
          </Button>
        </div>
      ) : null}
    </header>
  );
}

export function ReaderBody({
  className,
  children,
  ref,
  ...props
}: Omit<ComponentProps<"div">, "ref"> & { ref?: (element: HTMLDivElement | null) => void }) {
  const selectedKey = useReader()?.selectedKey;
  const scrollRef = useRef<HTMLDivElement>(null);
  const shownKey = useRef(selectedKey);
  useLayoutEffect(() => {
    if (shownKey.current === selectedKey) return;
    shownKey.current = selectedKey;
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [selectedKey]);
  return (
    <div
      data-slot="reader-body"
      ref={(element) => {
        scrollRef.current = element;
        ref?.(element);
      }}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] [scrollbar-width:thin]"
      {...props}
    >
      <div
        className={cn(
          "max-w-[50rem] pt-2 pb-10 max-md:pt-4 max-md:pb-8",
          paneInsetClass,
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}

export function ReaderTitle({ className, children, ...props }: ComponentProps<"h2">) {
  return (
    <h2
      data-reader-title=""
      tabIndex={-1}
      className={cn(
        "text-[1.4375rem]/7.5 font-semibold tracking-[-0.015em] rounded-sm outline-offset-2 [overflow-wrap:anywhere] max-md:text-[1.3125rem]/6.75",
        className,
      )}
      {...props}
    >
      {children}
    </h2>
  );
}

export function ReaderPending() {
  return (
    <>
      <ReaderHeader />
      <ReaderBody>
        <div aria-hidden="true" className="grid gap-5">
          <div className="grid gap-2">
            <SkeletonBlock className="h-5 w-40 rounded-md" />
            <SkeletonBlock className="h-7.5 w-3/4 rounded-md" />
          </div>
          <SkeletonBlock className="h-16 rounded-lg" />
          <SkeletonBlock className="h-40 rounded-lg" />
        </div>
        <LoadingStatus />
      </ReaderBody>
    </>
  );
}

export function ReaderError({
  error,
  errorTitle,
  unavailableTitle,
  onRetry,
}: {
  error: unknown;
  errorTitle: string;
  unavailableTitle: string;
  onRetry: () => void;
}) {
  return (
    <>
      <ReaderHeader />
      <ReaderBody>
        {isUnavailableError(error) ? (
          <EmptyState title={unavailableTitle} />
        ) : (
          <ErrorState error={error} title={errorTitle} onRetry={onRetry} />
        )}
      </ReaderBody>
    </>
  );
}
