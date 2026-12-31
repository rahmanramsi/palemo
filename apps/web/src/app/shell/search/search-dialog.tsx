import { plural } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { keepPreviousData } from "@tanstack/react-query";
import { useRouter, type LinkOptions } from "@tanstack/react-router";
import { FileTextIcon, FolderIcon, GaugeIcon, XIcon } from "lucide-react";
import { useRef, useState, type ReactNode, type RefObject } from "react";

import { useSearch } from "@/api/generated/endpoints/search/search";
import type { DivisionRef } from "@/api/generated/model/divisionRef";
import type { SearchPerson } from "@/api/generated/model/searchPerson";
import type { SearchResults } from "@/api/generated/model/searchResults";
import { withoutInferredOrigin } from "@/app/navigation-origin";
import { useSession } from "@/app/session";
import { leaveLayersByLink } from "@/app/shell/back-layers";
import { openRecord } from "@/app/shell/open-record";
import { matchesPage, searchPagesOf } from "@/app/shell/search/pages";
import { takeTyped } from "@/app/shell/search/early-typing";
import { SEARCH_MAX_LENGTH, SEARCH_MIN_LENGTH, searchText } from "@/app/shell/search/search-text";
import type { ShellLinkTarget } from "@/app/shell/shell-link";
import type { ShellViewer } from "@/app/shell/shell-model";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { personRefText } from "@/features/people/person-ref";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonText } from "@/shared/async/skeletons";
import { TaskNumber } from "@/shared/display/task-number";
import { taskStatusIcons, taskStatusLabels } from "@/shared/display/task-status";
import { initialsOf } from "@/shared/lib/initials";
import { isPlainClick } from "@/shared/lib/plain-click";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";

interface Hit {
  key: string;
  link: ShellLinkTarget;
  openInPlace?: () => boolean;
  body: ReactNode;
}

interface HitGroup {
  key: string;
  heading: string;
  hits: Hit[];
}

function ResultItem({ hit, onDone }: { hit: Hit; onDone: () => void }) {
  const router = useRouter();
  const options = hit.link as LinkOptions;
  return (
    <CommandItem
      value={hit.key}
      onSelect={() => {
        leaveLayersByLink();
        onDone();
        if (hit.openInPlace?.()) return;
        withoutInferredOrigin(() => void router.navigate(options));
      }}
    >
      {hit.body}
      <a
        href={withoutInferredOrigin(() => router.buildLocation(options).href)}
        tabIndex={-1}
        aria-hidden="true"
        draggable={false}
        className="absolute inset-0"
        onClick={(event) => {
          if (isPlainClick(event)) event.preventDefault();
          else event.stopPropagation();
        }}
      />
    </CommandItem>
  );
}

function Name({ children }: { children: string }) {
  return (
    <span title={children} className="min-w-0 truncate">
      {children}
    </span>
  );
}

function DivisionName({ children }: { children: string | null }) {
  return children ? (
    <CommandShortcut className="max-w-[40%] shrink-0 truncate tracking-normal">
      {children}
    </CommandShortcut>
  ) : null;
}

function useDataGroups(results: SearchResults | undefined, viewer: ShellViewer): HitGroup[] {
  const { i18n } = useLinguiRuntime();
  const { t } = useLingui();
  const { me } = useSession();
  if (!results) return [];
  const elsewhere = (division: DivisionRef) =>
    division.id === viewer.activeDivisionId ? null : division.name;
  const personLink = ({ id, division }: SearchPerson): ShellLinkTarget =>
    division
      ? {
          to: "/division/members",
          search: { member: personRefText({ id, divisionId: division.id }) },
        }
      : id === me?.user.id || viewer.tenantRole !== null
        ? { to: "/scores/$userId", params: { userId: id } }
        : { to: "/division/members" };
  return [
    {
      key: "tasks",
      heading: t`Tasks`,
      hits: results.tasks.map((task) => {
        const Icon = taskStatusIcons[task.status];
        const taskId = task.division.id === viewer.activeDivisionId ? task.key : task.id;
        return {
          key: `task:${task.id}`,
          link: { to: "/tasks/$taskId", params: { taskId }, search: { from: "tasks" } },
          body: (
            <>
              <Icon aria-hidden="true" />
              <span className="sr-only">{i18n._(taskStatusLabels[task.status])}, </span>
              <TaskNumber value={task.key} className="shrink-0" />
              <Name>{task.title}</Name>
              <DivisionName>{elsewhere(task.division)}</DivisionName>
            </>
          ),
        };
      }),
    },
    {
      key: "projects",
      heading: t`Projects`,
      hits: results.projects.map((project) => ({
        key: `project:${project.id}`,
        link: { to: "/projects/$projectId", params: { projectId: project.id } },
        body: (
          <>
            <FolderIcon aria-hidden="true" />
            <Name>{project.name}</Name>
            <DivisionName>{elsewhere(project.division)}</DivisionName>
          </>
        ),
      })),
    },
    {
      key: "kpis",
      heading: t`KPIs`,
      hits: results.kpis.map((kpi) => ({
        key: `kpi:${kpi.id}`,
        link: { to: "/kpis/$kpiId", params: { kpiId: kpi.id } },
        openInPlace: () => openRecord({ kind: "kpi", id: kpi.id }),
        body: (
          <>
            <GaugeIcon aria-hidden="true" />
            <Name>{kpi.name}</Name>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{kpi.year}</span>
            <DivisionName>{elsewhere(kpi.division)}</DivisionName>
          </>
        ),
      })),
    },
    {
      key: "people",
      heading: t`People`,
      hits: results.people.map((person) => ({
        key: `person:${person.id}`,
        link: personLink(person),
        openInPlace: () =>
          person.division !== null &&
          openRecord({ kind: "person", id: person.id, divisionId: person.division.id }),
        body: (
          <>
            <span
              aria-hidden="true"
              className="grid size-6 shrink-0 place-items-center rounded-full bg-shade text-[0.625rem] font-semibold"
            >
              {initialsOf(person.name)}
            </span>
            <Name>{person.name}</Name>
            <DivisionName>{person.division?.name ?? null}</DivisionName>
          </>
        ),
      })),
    },
    {
      key: "knowledge",
      heading: t`Knowledge`,
      hits: results.knowledge.map((item) => ({
        key: `knowledge:${item.id}`,
        link: { to: "/knowledge/$id", params: { id: item.id } },
        body: (
          <>
            <FileTextIcon aria-hidden="true" />
            <Name>{item.title}</Name>
            <DivisionName>{elsewhere(item.division)}</DivisionName>
          </>
        ),
      })),
    },
  ];
}

function usePageGroup(query: string, viewer: ShellViewer): HitGroup {
  const { i18n } = useLinguiRuntime();
  const { t } = useLingui();
  return {
    key: "pages",
    heading: t`Pages`,
    hits: searchPagesOf(viewer)
      .map((page) => ({ ...page, text: i18n._(page.label) }))
      .filter((page) => matchesPage(page.text, query))
      .map(({ key, link, icon: Icon, text }) => ({
        key: `page:${key}`,
        link,
        body: (
          <>
            <Icon aria-hidden="true" />
            <Name>{text}</Name>
          </>
        ),
      })),
  };
}

function SearchBody({
  viewer,
  inputRef,
  onDone,
}: {
  viewer: ShellViewer;
  inputRef: RefObject<HTMLInputElement | null>;
  onDone: () => void;
}) {
  const { t } = useLingui();
  const [text, setText] = useState("");
  const typed = searchText(text);
  const settled = useDebouncedValue(typed);
  const wanted = typed.length >= SEARCH_MIN_LENGTH;
  const enabled = wanted && settled.length >= SEARCH_MIN_LENGTH;
  const query = useSearch(
    { q: settled },
    { query: { enabled, placeholderData: keepPreviousData } },
  );
  const pages = usePageGroup(typed, viewer);
  const data = useDataGroups(wanted ? query.data : undefined, viewer);
  const groups = [pages, ...data].filter((group) => group.hits.length > 0);
  const loading = wanted && !query.error && (settled !== typed || query.isFetching);
  const failed = wanted && settled === typed && query.error !== null;
  const count = groups.reduce((sum, group) => sum + group.hits.length, 0);
  const found =
    count === 0 ? t`No matches` : plural(count, { one: "# result", other: "# results" });
  return (
    <Command shouldFilter={false} label={t`Search`}>
      <div className="flex items-center max-md:pe-1">
        <div className="min-w-0 flex-1">
          <CommandInput
            ref={inputRef}
            placeholder={t`Search`}
            maxLength={SEARCH_MAX_LENGTH}
            value={text}
            onValueChange={setText}
            onFocus={() => {
              const early = takeTyped();
              if (early) setText((current) => (current + early).slice(0, SEARCH_MAX_LENGTH));
            }}
          />
        </div>
        <DialogClose
          render={
            <Button variant="ghost" size="icon" className="mt-1 size-11 shrink-0 md:hidden" />
          }
        >
          <XIcon aria-hidden="true" />
          <span className="sr-only">{t`Close`}</span>
        </DialogClose>
      </div>
      <span role="status" className="sr-only">
        {typed === "" || loading || failed ? "" : found}
      </span>
      <CommandList
        label={t`Search results`}
        aria-busy={loading || undefined}
        className="h-[min(26rem,50dvh)] max-h-none max-md:h-[min(26rem,calc(100dvh-env(safe-area-inset-top,0px)-5rem))]"
      >
        {loading || failed ? null : <CommandEmpty>{t`No matches`}</CommandEmpty>}
        {groups.map((group) => (
          <CommandGroup key={group.key} heading={group.heading}>
            {group.hits.map((hit) => (
              <ResultItem key={hit.key} hit={hit} onDone={onDone} />
            ))}
          </CommandGroup>
        ))}
        {loading ? (
          <>
            {query.data ? null : (
              <div aria-hidden="true" className="grid gap-3 px-3 py-2">
                <SkeletonText width="60%" className="h-5" />
                <SkeletonText width="75%" className="h-5" />
                <SkeletonText width="50%" className="h-5" />
              </div>
            )}
            <LoadingStatus />
          </>
        ) : null}
        {failed ? (
          <ErrorState
            title={t`Search couldn’t be loaded`}
            error={query.error}
            onRetry={() => void query.refetch()}
            className="m-1"
          />
        ) : null}
      </CommandList>
    </Command>
  );
}

export default function SearchDialog({
  open,
  onOpenChange,
  viewer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  viewer: ShellViewer;
}) {
  const { t } = useLingui();
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-search-dialog=""
        initialFocus={inputRef}
        showCloseButton={false}
        className="top-[max(1rem,18dvh)] translate-y-0 overflow-hidden rounded-xl! p-0 duration-0 data-ending-style:duration-0 data-ending-style:scale-100 data-starting-style:scale-100 max-md:top-[calc(0.5rem+env(safe-area-inset-top,0px))] sm:max-w-xl"
      >
        <DialogTitle className="sr-only">{t`Search`}</DialogTitle>
        <SearchBody viewer={viewer} inputRef={inputRef} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
