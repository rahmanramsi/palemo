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

export const KNOWLEDGE_LINKS_MAX = 10;

export interface KnowledgeLinksSectionProps {
  targetType: KnowledgeLinkTargetType;
  targetId: string;
  links: readonly (KnowledgeLinkItem | RelatedKnowledge)[];
  canLink: boolean;
  divisionId?: string | undefined;
  title?: string | undefined;
  card?: boolean | undefined;
  headingId: string;
  footer?: ReactNode;
  autoOpen?: boolean | undefined;
  onAutoOpened?: (() => void) | undefined;
}

const USER_SCROLL = ["wheel", "touchstart", "keydown", "pointerdown"] as const;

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
  const focusTo = useRef<{ entryId?: string | undefined } | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const requestFocus = (entryId?: string) => {
    focusTo.current = { entryId };
    setFocusTick((n) => n + 1);
  };
  const linkButton = useRef<HTMLButtonElement>(null);
  const unlinkButtons = useRef(new Map<string, HTMLButtonElement>());

  const direct = links.filter((l) => targetType !== "task" || inheritedFrom(l) === "task");
  const atLimit = direct.length >= KNOWLEDGE_LINKS_MAX;
  const linkedIds = links.map((l) => l.id);
  const unlinkable = links.filter(
    (l) => canLink && (targetType !== "task" || inheritedFrom(l) === "task"),
  );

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

  if (links.length === 0 && !picking) {
    return action ? <div id={headingId}>{action}</div> : null;
  }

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
      {links.length === 0 ? null : (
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
