import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { ArrowDownIcon, FileTextIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { KnowledgeItem } from "@/api/generated/model/knowledgeItem";
import type { KnowledgeSort } from "@/api/generated/model/knowledgeSort";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  KnowledgeAccessLabel,
  OpenCommentsMark,
} from "@/features/knowledge/components/knowledge-cells";
import { UpdatedDate } from "@/features/knowledge/components/updated-date";
import { knowledgeKindLabels } from "@/features/knowledge/labels";
import { nextSort, sortParts, type SortColumn } from "@/features/knowledge/list-sort";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { initialsOf } from "@/shared/lib/initials";
import { cn } from "@/shared/lib/utils";

const kindClass = "w-32 @max-4xl:w-24 @max-3xl:hidden";
const headClass = "text-[0.8125rem] font-normal text-muted-foreground";

function SortHead({
  column,
  sort,
  className,
  children,
}: {
  column: SortColumn;
  sort: KnowledgeSort | undefined;
  className?: string;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const list = useListSearch();
  const { by, dir } = sortParts(sort);
  const active = by === column;
  const next = nextSort(sort, column);
  return (
    <TableHead
      className={cn(headClass, className)}
      aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : undefined}
    >
      <button
        type="button"
        onClick={() => list.setFilters({ sort: next }, { replace: true })}
        className="-mx-1.5 inline-flex h-7 items-center gap-1 rounded-md px-1.5 hover:bg-muted hover:text-foreground pointer-coarse:h-11"
      >
        {children}
        <ArrowDownIcon
          aria-hidden="true"
          className={cn("size-3.5", !active && "invisible", dir === "asc" && "rotate-180")}
        />
        <span className="sr-only">
          {sortParts(next).dir === "asc" ? t`, sort ascending` : t`, sort descending`}
        </span>
      </button>
    </TableHead>
  );
}

export function KnowledgeTableFrame({
  sort,
  shared,
  busy = false,
  children,
}: {
  sort: KnowledgeSort | undefined;
  shared: boolean;
  busy?: boolean;
  children: ReactNode;
}) {
  const { t } = useLingui();
  return (
    <Table aria-label={t`Knowledge`} aria-busy={busy || undefined} className="min-w-lg table-fixed">
      <TableHeader className="sticky top-0 z-10 bg-background">
        <TableRow className="hover:bg-transparent">
          <SortHead column="title" sort={sort}>{t`Name`}</SortHead>
          <SortHead column="kind" sort={sort} className={kindClass}>{t`Kind`}</SortHead>
          <SortHead
            column="updated_by"
            sort={sort}
            className="w-52 @max-4xl:w-36"
          >{t`Updated by`}</SortHead>
          <SortHead
            column="updated_at"
            sort={sort}
            className="w-36 @max-4xl:w-32"
          >{t`Updated`}</SortHead>
          <TableHead className={cn(headClass, "w-44 @max-4xl:w-28")}>
            {shared ? t`Division` : t`Access`}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>{children}</TableBody>
    </Table>
  );
}

export function KnowledgeTableRow({
  item,
  shared,
  onPrefetch,
}: {
  item: KnowledgeItem;
  shared: boolean;
  onPrefetch: (id: string) => void;
}) {
  const { i18n } = useLinguiRuntime();
  const person = item.updated_by.name;
  return (
    <TableRow
      className="relative transition-none"
      data-knowledge-row={item.id}
      onPointerEnter={() => onPrefetch(item.id)}
      onFocus={() => onPrefetch(item.id)}
    >
      <TableCell className="h-12">
        <span className="flex min-w-0 items-center gap-2.5">
          <FileTextIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <Link
            to="/knowledge/$id"
            params={{ id: item.id }}
            title={item.title}
            dir="auto"
            className="truncate font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
          >
            {item.title}
          </Link>
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums empty:hidden">
            <OpenCommentsMark count={item.open_comment_count} />
          </span>
        </span>
      </TableCell>
      <TableCell className={kindClass}>{i18n._(knowledgeKindLabels[item.kind])}</TableCell>
      <TableCell>
        <span className="flex min-w-0 items-center gap-2">
          <Avatar size="sm" aria-hidden="true" className="@max-4xl:hidden">
            <AvatarFallback className="text-[0.625rem]! font-semibold text-foreground">
              {initialsOf(person)}
            </AvatarFallback>
          </Avatar>
          <span className="truncate" title={person}>
            {person}
          </span>
        </span>
      </TableCell>
      <TableCell>
        <Link
          to="/knowledge/$id"
          params={{ id: item.id }}
          tabIndex={-1}
          className="relative z-1 outline-none"
        >
          <UpdatedDate at={item.updated_at} />
        </Link>
      </TableCell>
      <TableCell className="text-muted-foreground">
        {shared ? (
          <span className="block truncate" title={item.division_name}>
            {item.division_name}
          </span>
        ) : (
          <KnowledgeAccessLabel status={item.status} shares={item.shares_count} />
        )}
      </TableCell>
    </TableRow>
  );
}

export function KnowledgeTableSkeleton({ rows }: { rows: number }) {
  return Array.from({ length: rows }, (_, index) => (
    <TableRow key={index} aria-hidden="true" className="hover:bg-transparent">
      <TableCell className="h-12">
        <SkeletonBlock className="h-4 w-3/5" />
      </TableCell>
      <TableCell className={kindClass}>
        <SkeletonBlock className="h-4 w-14" />
      </TableCell>
      <TableCell>
        <SkeletonBlock className="h-4 w-32" />
      </TableCell>
      <TableCell>
        <SkeletonBlock className="h-4 w-16" />
      </TableCell>
      <TableCell>
        <SkeletonBlock className="h-4 w-20" />
      </TableCell>
    </TableRow>
  ));
}
