// The ONE knowledge-links block for objective, KPI, project and task detail pages
// (contract-web.md §B4): linked items (title link to /knowledge/$id, kind badge; for tasks also
// "From KPI" / "From project"), "Link knowledge" (searchable combobox over GET /knowledge, lazy
// chunk loaded on first open) and Unlink per direct link (Undo toast), both only with `canLink`
// (`permissions.can_link_knowledge`; display only, the API re-checks). At most 10 direct links per
// target (422 `knowledge_link_limit` is the server's answer).
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { LinkIcon, PlusIcon, UnlinkIcon } from "lucide-react";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";

import { problemMessage } from "@/api/problem-messages";
import type { KnowledgeLinkItem } from "@/api/generated/model/knowledgeLinkItem";
import type { KnowledgeLinkTargetType } from "@/api/generated/model/knowledgeLinkTargetType";
import type { RelatedKnowledge } from "@/api/generated/model/relatedKnowledge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import { KindBadge, KnowledgeLink } from "@/features/knowledge/components/knowledge-cells";
import { useKnowledgeLinkMutations } from "@/features/knowledge/links/mutations";
import { DetailSection } from "@/shared/detail/detail-page";
import { lazyWithRetry } from "@/shared/lib/lazy";

const KnowledgeLinkPicker = lazyWithRetry(
  () => import("@/features/knowledge/links/knowledge-link-picker"),
);

/** Direct links per target (API: 422 `knowledge_link_limit` above this). */
export const KNOWLEDGE_LINKS_MAX = 10;

export interface KnowledgeLinksSectionProps {
  targetType: KnowledgeLinkTargetType;
  targetId: string;
  /**
   * From the detail response: `ObjectiveDetail.knowledge_links`, `Kpi.knowledge_links` (single-KPI
   * GET only; `[]` when absent), `ProjectDetail.knowledge_links`, `TaskDetail.related_knowledge`
   * (only entries with `inherited_from: "task"` can be unlinked).
   */
  links: readonly (KnowledgeLinkItem | RelatedKnowledge)[];
  /** `permissions.can_link_knowledge` of the target. Display only; the API re-checks. */
  canLink: boolean;
  /** The target's division: the picker lists its knowledge first. */
  divisionId?: string | undefined;
  /** Section title; default "Knowledge". Task detail passes "Standards". */
  title?: string | undefined;
  /** Render as an aside card (DetailSection `card`). */
  card?: boolean | undefined;
  /** DetailSection heading id (unique per page). */
  headingId: string;
  /** Optional content under the list (e.g. a link to the division's knowledge). */
  footer?: ReactNode;
  /**
   * Open the picker once on mount (a "Link knowledge" entry point elsewhere, e.g. `#link-knowledge`)
   * and scroll the section into view once the page above it has settled. Ignored without `canLink`.
   */
  autoOpen?: boolean | undefined;
  /** Called once after `autoOpen` was handled (e.g. to drop the hash that asked for it). */
  onAutoOpened?: (() => void) | undefined;
}

const USER_SCROLL = ["wheel", "touchstart", "keydown", "pointerdown"] as const;

/**
 * Scroll `el` to the top of the view and keep it there while sections above it still load (tasks,
 * activity: they arrive after pauses, so stillness proves nothing), for 2.5 s or until the user
 * scrolls. The page's scroll-padding keeps it clear of the header and the bottom nav.
 */
function scrollIntoViewWhenSettled(el: HTMLElement) {
  let frame = 0;
  let last = "";
  const started = performance.now();
  const stop = () => {
    cancelAnimationFrame(frame);
    for (const type of USER_SCROLL) window.removeEventListener(type, stop);
  };
  for (const type of USER_SCROLL)
    window.addEventListener(type, stop, { passive: true, once: true });
  const step = () => {
    // Its place on the page, and the page's height (more room below lets it reach the top).
    const at = `${el.getBoundingClientRect().top + window.scrollY}:${document.documentElement.scrollHeight}`;
    if (at !== last) {
      last = at;
      el.scrollIntoView({ block: "start", behavior: "instant" });
    }
    if (performance.now() - started > 2500) stop();
    else frame = requestAnimationFrame(step);
  };
  step();
}

type Entry = KnowledgeLinkItem | RelatedKnowledge;

function inheritedFrom(entry: Entry): RelatedKnowledge["inherited_from"] {
  return "inherited_from" in entry ? entry.inherited_from : "task";
}

export function KnowledgeLinksSection({
  targetType,
  targetId,
  links,
  canLink,
  divisionId,
  title,
  card,
  headingId,
  footer,
  autoOpen,
  onAutoOpened,
}: KnowledgeLinksSectionProps) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const mutations = useKnowledgeLinkMutations(targetType, targetId);
  const [picking, setPicking] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  // Focus after the picker closes or a link goes (WCAG 2.4.3): an Unlink button (entry id), the
  // "Link knowledge" button, else the heading. Applied once the list shows the change.
  const focusTo = useRef<{ entryId?: string | undefined } | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const requestFocus = (entryId?: string) => {
    focusTo.current = { entryId };
    setFocusTick((n) => n + 1);
  };
  const linkButton = useRef<HTMLButtonElement>(null);
  const unlinkButtons = useRef(new Map<string, HTMLButtonElement>());

  // On a task, inherited entries are not this target's links (no Unlink, not counted).
  const direct = links.filter((l) => targetType !== "task" || inheritedFrom(l) === "task");
  const atLimit = direct.length >= KNOWLEDGE_LINKS_MAX;
  const linkedIds = links.map((l) => l.id);
  const unlinkable = links.filter(
    (l) => canLink && (targetType !== "task" || inheritedFrom(l) === "task"),
  );

  // `autoOpen`: once each time it turns on. The picker opens in the same render (state adjusted
  // during render); the scroll and the callback run after commit. The callback is read from a ref.
  const [autoSeen, setAutoSeen] = useState(false);
  if (!!autoOpen !== autoSeen) {
    setAutoSeen(!!autoOpen);
    if (autoOpen && canLink && !atLimit) setPicking(true);
  }
  const autoScrolled = useRef(false);
  const onAutoOpenedRef = useRef(onAutoOpened);
  useEffect(() => {
    onAutoOpenedRef.current = onAutoOpened;
  });
  useEffect(() => {
    if (!autoOpen) {
      autoScrolled.current = false;
      return;
    }
    if (autoScrolled.current) return;
    autoScrolled.current = true;
    const section = document.getElementById(headingId)?.closest("section");
    // Not cancelled on cleanup: it ends by itself (and StrictMode's second run returns early).
    if (section) scrollIntoViewWhenSettled(section);
    onAutoOpenedRef.current?.();
  }, [autoOpen, headingId]);

  useEffect(() => {
    const want = focusTo.current;
    if (!want || picking) return;
    const target =
      (want.entryId ? unlinkButtons.current.get(want.entryId) : undefined) ??
      linkButton.current ??
      document.getElementById(headingId);
    target?.focus({ preventScroll: true });
    // "nearest" with the page's scroll-padding: clear of the header and the phone's bottom nav.
    target?.scrollIntoView({ block: "nearest", behavior: "instant" });
    focusTo.current = null;
  }, [focusTick, picking, links, headingId]);

  const unlink = async (entry: Entry) => {
    setRemoving(entry.id);
    const at = unlinkable.findIndex((l) => l.id === entry.id);
    const neighbour = unlinkable[at + 1] ?? unlinkable[at - 1];
    try {
      await mutations.remove(entry.id);
      requestFocus(neighbour?.id);
      const name = entry.title;
      let restoring = false;
      const toastId = toast.add({
        type: "success",
        title: t`Unlinked ${name}`,
        timeout: 8000,
        actionProps: {
          children: t`Undo`,
          onClick: () => {
            if (restoring) return;
            restoring = true;
            toast.close(toastId);
            mutations.add(entry.id).catch((e: unknown) => {
              toast.add({ type: "error", title: i18n._(problemMessage(e)) });
            });
          },
        },
      });
    } catch (e) {
      toast.add({ type: "error", title: i18n._(problemMessage(e)) });
    } finally {
      setRemoving(null);
    }
  };

  const action =
    canLink && !atLimit && !picking ? (
      <Button
        ref={linkButton}
        type="button"
        variant="outline"
        size="sm"
        className="pointer-coarse:h-11"
        onClick={() => setPicking(true)}
      >
        <PlusIcon aria-hidden="true" data-icon="inline-start" />
        {t`Link knowledge`}
      </Button>
    ) : null;

  return (
    <DetailSection
      id={headingId}
      title={title ?? t`Knowledge`}
      card={card ?? false}
      action={action}
    >
      {picking ? (
        <Suspense fallback={<div className="h-9" aria-hidden="true" />}>
          <KnowledgeLinkPicker
            divisionId={divisionId}
            excludeIds={linkedIds}
            onPick={async (id) => {
              await mutations.add(id);
              setPicking(false);
              requestFocus(id);
            }}
            onCancel={() => {
              setPicking(false);
              requestFocus();
            }}
          />
        </Suspense>
      ) : null}
      {links.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t`No linked knowledge`}</p>
      ) : (
        <ul className="grid gap-2">
          {links.map((entry) => {
            const from = inheritedFrom(entry);
            const own = targetType !== "task" || from === "task";
            const name = entry.title;
            return (
              <li key={entry.id} className="flex min-w-0 items-start gap-2 text-sm">
                <LinkIcon
                  aria-hidden="true"
                  className="mt-1 size-4 shrink-0 text-muted-foreground"
                />
                <div className="grid min-w-0 flex-1 gap-1">
                  <KnowledgeLink item={entry} />
                  <div className="flex flex-wrap items-center gap-1.5">
                    <KindBadge kind={entry.kind} />
                    {from === "kpi" ? (
                      <span className="text-xs text-muted-foreground">{t`From KPI`}</span>
                    ) : from === "project" ? (
                      <span className="text-xs text-muted-foreground">{t`From project`}</span>
                    ) : null}
                  </div>
                </div>
                {canLink && own ? (
                  <Button
                    ref={(el) => {
                      if (el) unlinkButtons.current.set(entry.id, el);
                      else unlinkButtons.current.delete(entry.id);
                    }}
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="shrink-0 pointer-coarse:size-11"
                    aria-label={t`Unlink ${name}`}
                    title={t`Unlink ${name}`}
                    aria-disabled={removing === entry.id || undefined}
                    onClick={() => {
                      if (removing !== entry.id) void unlink(entry);
                    }}
                  >
                    <UnlinkIcon aria-hidden="true" />
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {canLink && atLimit ? (
        <p className="text-xs text-muted-foreground">
          {t`${KNOWLEDGE_LINKS_MAX} of ${KNOWLEDGE_LINKS_MAX} linked`}
        </p>
      ) : null}
      {footer}
    </DetailSection>
  );
}
