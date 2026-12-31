import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Plural, Trans, useLingui } from "@lingui/react/macro";

import { useActiveDivisionId } from "@/app/active-division";
import { useAreaLabel } from "@/app/shell/use-page-title";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Navigate, useNavigate } from "@tanstack/react-router";
import {
  AlertTriangleIcon,
  CheckIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  CircleSlashIcon,
  DownloadIcon,
  FileSpreadsheetIcon,
  Loader2Icon,
  PencilIcon,
  PlusIcon,
  UploadIcon,
  XIcon,
} from "lucide-react";
import { Suspense, useEffect, useId, useRef, useState } from "react";

import { isApiError } from "@/api/client";
import {
  commitObjectiveImport,
  getGetObjectiveImportTemplateUrl,
  previewObjectiveImport,
} from "@/api/generated/endpoints/objectives/objectives";
import type { ImportEntity } from "@/api/generated/model/importEntity";
import type { ImportIssue } from "@/api/generated/model/importIssue";
import type { ImportRow } from "@/api/generated/model/importRow";
import type { ImportRowStatus } from "@/api/generated/model/importRowStatus";
import type { ObjectiveImport } from "@/api/generated/model/objectiveImport";
import { problemMessage } from "@/api/problem-messages";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { toast } from "@/components/ui/toast-manager";
import { auditFieldLabels } from "@/features/audit/field-labels";
import {
  ReplacedStatements,
  replacementsOf,
  useLinkedObjectiveCounts,
  useReplacementLabels,
} from "@/features/objective-import/components/replaced-statements";
import { IssueText } from "@/features/objective-import/components/issue-text";
import { useExportObjectivesFile } from "@/features/objective-import/export";
import { useObjectiveAccess } from "@/features/objectives/access";
import { useDivisionDetail } from "@/features/objectives/queries";
import { currentYear, yearOptions } from "@/features/objectives/year";
import { showErrorToast } from "@/shared/async/action-error-toast";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { RequestIdCopy } from "@/shared/async/request-id";
import { BarActionLabel, barActionSizeClass } from "@/shared/components/bar-action";
import { PageFrame, type PageFrameProps } from "@/shared/components/page-frame";
import { StatusBadge, type StatusTone } from "@/shared/display/status-badge";
import { SelectField } from "@/shared/forms/select-field";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";
import { downloadFile } from "@/shared/lib/download";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { useFormat } from "@/shared/lib/format";
import { framedTableClass } from "@/shared/data-table/framed-table";
import { cn } from "@/shared/lib/utils";

const ConfirmDialog = lazyWithRetry(() => import("@/shared/overlays/confirm-dialog"));

const routeApi = getRouteApi("/_app/division/import");
const title = msg`Import objectives`;

const API_MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const PREVIEW_ROWS_PER_REVEAL = 100;

const entityLabels: Record<ImportEntity, MessageDescriptor> = {
  vision: msg`Vision`,
  mission: msg`Mission`,
  objective: msg`Objective`,
  kpi: msg`KPI`,
  project: msg`Project`,
  task: msg`Task`,
  checkin: msg`Period actual`,
};

const statusLabels: Record<ImportRowStatus, MessageDescriptor> = {
  create: msg`New`,
  update: msg`Updated`,
  unchanged: msg`Unchanged`,
  error: msg`Error`,
  skipped: msg`Skipped`,
};

const statusTone: Record<ImportRowStatus, StatusTone> = {
  create: "info",
  update: "warning",
  unchanged: "neutral",
  error: "danger",
  skipped: "neutral",
};

const statusIcon = {
  create: PlusIcon,
  update: PencilIcon,
  unchanged: CheckIcon,
  error: CircleAlertIcon,
  skipped: CircleSlashIcon,
} as const;

type FileProblem = "type" | "size";

type Selected = { file: File; seq: number };

type PreviewState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; error: unknown }
  | { status: "done"; result: ObjectiveImport };

function isXlsx(file: File) {
  return file.name.toLowerCase().endsWith(".xlsx");
}

function uploadErrorMessage(error: unknown): MessageDescriptor {
  if (isApiError(error) && error.status === 413) return msg`File exceeds 10 MB`;
  if (isApiError(error) && error.status === 415) return msg`.xlsx files only`;
  return problemMessage(error);
}

function UploadError({ error, titleText }: { error: unknown; titleText: string }) {
  const { i18n } = useLinguiRuntime();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, [error]);
  return (
    <Alert
      ref={ref}
      tabIndex={-1}
      variant="destructive"
      role="alert"
      className="max-w-3xl outline-none"
    >
      <CircleAlertIcon aria-hidden="true" />
      <AlertTitle>{titleText}</AlertTitle>
      <AlertDescription>
        <p>{i18n._(uploadErrorMessage(error))}</p>
        {isApiError(error) && error.requestId ? (
          <RequestIdCopy requestId={error.requestId} />
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

function IssuePlace({ issue }: { issue: ImportIssue }) {
  const { t } = useLingui();
  const parts: string[] = [];
  if (issue.sheet) {
    const sheet = issue.sheet;
    parts.push(t`Sheet ${sheet}`);
  }
  if (issue.row !== null) {
    const row = issue.row;
    parts.push(t`Row ${row}`);
  }
  if (issue.column) {
    const column = issue.column;
    parts.push(t`Column ${column}`);
  }
  if (parts.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
      {parts.map((p) => (
        <span key={p}>{p}</span>
      ))}
    </span>
  );
}

function IssueLine({ issue, showPlace = true }: { issue: ImportIssue; showPlace?: boolean }) {
  const { t } = useLingui();
  const error = issue.severity === "error";
  return (
    <li className="flex items-start gap-2">
      {error ? (
        <CircleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />
      ) : (
        <AlertTriangleIcon
          aria-hidden="true"
          className="mt-0.5 size-4 shrink-0 text-status-warning"
        />
      )}
      <span className="grid min-w-0 gap-0.5">
        <span className="[overflow-wrap:anywhere]">
          <span className="sr-only">{error ? t`Error` : t`Warning`}: </span>
          <IssueText issue={issue} />
        </span>
        {showPlace ? <IssuePlace issue={issue} /> : null}
      </span>
    </li>
  );
}

function RecordName({ row }: { row: ImportRow }) {
  const name = row.name || row.key;
  if (row.status !== "update" || !row.previous_name) {
    return <span className="font-medium [overflow-wrap:anywhere]">{name}</span>;
  }
  return (
    <span className="[overflow-wrap:anywhere]">
      <del className="text-muted-foreground decoration-muted-foreground/60">
        {row.previous_name}
      </del>
      {" → "}
      <ins className="font-medium no-underline">{name}</ins>
    </span>
  );
}

const DIVISION_MISMATCH = "division_mismatch";

function DivisionMismatchAlert({
  fileDivision,
  targetDivision,
  announce,
}: {
  fileDivision: string | null;
  targetDivision: string | undefined;
  announce: boolean;
}) {
  const { t } = useLingui();
  return (
    <Alert
      role={announce ? "alert" : "group"}
      aria-labelledby={announce ? undefined : "import-division-mismatch-title"}
      className="max-w-3xl border-status-warning/50 *:[svg]:text-status-warning"
    >
      <AlertTriangleIcon aria-hidden="true" />
      <AlertTitle id={announce ? undefined : "import-division-mismatch-title"}>
        {t`Different division`}
      </AlertTitle>
      <AlertDescription>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5">
          {fileDivision ? (
            <>
              <dt className="text-muted-foreground">{t`Division in file`}</dt>
              <dd className="font-medium [overflow-wrap:anywhere] text-foreground">
                {fileDivision}
              </dd>
            </>
          ) : null}
          {targetDivision ? (
            <>
              <dt className="text-muted-foreground">{t`Import into`}</dt>
              <dd className="font-medium [overflow-wrap:anywhere] text-foreground">
                {targetDivision}
              </dd>
            </>
          ) : null}
        </dl>
      </AlertDescription>
    </Alert>
  );
}

function StatusChip({ status }: { status: ImportRowStatus }) {
  const { i18n } = useLinguiRuntime();
  return (
    <StatusBadge tone={statusTone[status]} icon={statusIcon[status]}>
      {i18n._(statusLabels[status])}
    </StatusBadge>
  );
}

const summaryStatuses = ["create", "update", "unchanged", "error"] as const;

function SummaryTable({ result }: { result: ObjectiveImport }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const format = useFormat();
  const entities = result.summary.entities;
  const hasSkipped = entities.some((e) => e.skipped > 0);
  const columns: readonly ImportRowStatus[] = hasSkipped
    ? [...summaryStatuses, "skipped"]
    : summaryStatuses;
  const num = (n: number) =>
    n === 0 ? <span className="text-muted-foreground">0</span> : format.number(n);
  return (
    <>
      <dl className="divide-y rounded-lg border bg-card text-sm sm:hidden">
        {entities.map((e) => {
          const filled = columns.filter((s) => e[s] > 0);
          return (
            <div key={e.entity} className="flex items-baseline justify-between gap-3 px-3 py-2">
              <dt className="shrink-0">{i18n._(entityLabels[e.entity])}</dt>
              <dd className="flex flex-wrap justify-end gap-x-3 gap-y-1 text-muted-foreground">
                {filled.length === 0 ? <span className="font-numeric">0</span> : null}
                {filled.map((s) => (
                  <span
                    key={s}
                    className={cn("whitespace-nowrap", s === "error" && "text-destructive")}
                  >
                    {i18n._(statusLabels[s])}{" "}
                    <span
                      className={cn(
                        "font-numeric font-medium tabular-nums",
                        s !== "error" && "text-foreground",
                      )}
                    >
                      {format.number(e[s])}
                    </span>
                  </span>
                ))}
              </dd>
            </div>
          );
        })}
      </dl>
      <div
        className={cn(
          "relative hidden max-w-3xl overflow-x-auto rounded-lg border bg-card sm:block",
          framedTableClass,
        )}
      >
        <table className="w-full text-sm">
          <caption className="sr-only">{t`Rows per record type`}</caption>
          <thead>
            <tr className="border-b text-xs text-muted-foreground">
              <th scope="col" className="px-3 py-2 text-left font-medium">
                {t`Record`}
              </th>
              {columns.map((s) => (
                <th key={s} scope="col" className="px-3 py-2 text-right font-medium">
                  {i18n._(statusLabels[s])}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="font-numeric tabular-nums">
            {entities.map((e) => (
              <tr key={e.entity} className="border-b last:border-b-0">
                <th scope="row" className="px-3 py-2 text-left font-normal">
                  {i18n._(entityLabels[e.entity])}
                </th>
                {columns.map((s) => (
                  <td
                    key={s}
                    className={cn(
                      "px-3 py-2 text-right",
                      s === "error" && e.error > 0 && "font-semibold text-destructive",
                    )}
                  >
                    {num(e[s])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

type RowFilter = ImportRowStatus | "issues";

function RowsTable({ rows }: { rows: readonly ImportRow[] }) {
  const { t } = useLingui();
  const rowText = (row: number) => t`Row ${row}`;
  const { i18n } = useLinguiRuntime();
  const format = useFormat();
  const [filter, setFilter] = useState<RowFilter | undefined>(
    rows.some((r) => r.status === "error") ? "error" : undefined,
  );
  const [shown, setShown] = useState(PREVIEW_ROWS_PER_REVEAL);
  const filtered = rows.filter((r) =>
    filter === undefined ? true : filter === "issues" ? r.issues.length > 0 : r.status === filter,
  );
  const visible = filtered.slice(0, shown);
  const fieldLabel = (f: string) => {
    const label = auditFieldLabels[f];
    return label ? i18n._(label) : f;
  };
  const details = (r: ImportRow) =>
    r.changed_fields.length > 0 || r.issues.length > 0 ? (
      <div className="grid gap-1">
        {r.changed_fields.length > 0 ? (
          <span className="text-xs text-muted-foreground">
            {t`Changes`}{" "}
            <span className="text-foreground">{r.changed_fields.map(fieldLabel).join(", ")}</span>
          </span>
        ) : null}
        {r.issues.length > 0 ? (
          <ul className="grid gap-1">
            {r.issues.map((issue, i) => (
              <IssueLine key={i} issue={issue} showPlace={Boolean(issue.column)} />
            ))}
          </ul>
        ) : null}
      </div>
    ) : null;
  const count = (s: RowFilter) =>
    s === "issues"
      ? rows.filter((r) => r.issues.length > 0).length
      : rows.filter((r) => r.status === s).length;
  const issueCount = format.number(count("issues"));
  const rowStatuses: ImportRowStatus[] = ["error", "create", "update", "unchanged"];
  if (count("skipped") > 0) rowStatuses.push("skipped");
  const options: { value: RowFilter; label: string }[] = [
    ...rowStatuses.map((s) => {
      const n = format.number(count(s));
      const label = i18n._(statusLabels[s]);
      return { value: s, label: t`${label} (${n})` };
    }),
    {
      value: "issues",
      label: t`With warnings or errors (${issueCount})`,
    },
  ];
  return (
    <section aria-labelledby="import-rows-heading" className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h3 id="import-rows-heading" className="font-heading text-base font-semibold">
          {t`Rows`}{" "}
          <span className="font-numeric text-muted-foreground tabular-nums">
            {format.number(rows.length)}
          </span>
        </h3>
        <SelectField
          label={t`Status`}
          className="w-64 max-w-full"
          value={filter}
          allLabel={t`All rows`}
          options={options}
          onChange={(value) => {
            setFilter(value as RowFilter | undefined);
            setShown(PREVIEW_ROWS_PER_REVEAL);
          }}
        />
      </div>
      {visible.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          {t`No rows`}
        </p>
      ) : (
        <>
          <ul className="grid gap-2 md:hidden">
            {visible.map((r) => (
              <li
                key={`${r.sheet}:${r.row}:${r.entity}:${r.key}`}
                className="grid gap-2 rounded-lg border bg-card p-3 text-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="grid min-w-0 gap-0.5">
                    <span className="text-xs text-muted-foreground">
                      {i18n._(entityLabels[r.entity])}
                    </span>
                    <RecordName row={r} />
                  </span>
                  <StatusChip status={r.status} />
                </div>
                <span className="text-xs [overflow-wrap:anywhere] text-muted-foreground">
                  {r.sheet} <span className="ms-1 font-numeric tabular-nums">{rowText(r.row)}</span>
                </span>
                {details(r)}
              </li>
            ))}
          </ul>
          <div
            className={cn(
              "relative hidden overflow-x-auto rounded-lg border bg-card md:block",
              framedTableClass,
            )}
          >
            <table className="w-full text-sm">
              <caption className="sr-only">{t`Rows of the file`}</caption>
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th
                    scope="col"
                    className="px-3 py-2 text-left w-44 font-medium whitespace-nowrap"
                  >
                    {t`Sheet and row`}
                  </th>
                  <th scope="col" className="w-1/3 px-3 py-2 text-left font-medium">
                    {t`Record`}
                  </th>
                  <th scope="col" className="w-36 px-3 py-2 text-left font-medium">
                    {t`Status`}
                  </th>
                  <th scope="col" className="min-w-64 px-3 py-2 text-left font-medium">
                    {t`Details`}
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr
                    key={`${r.sheet}:${r.row}:${r.entity}:${r.key}`}
                    className="border-b align-top last:border-b-0"
                  >
                    <td className="px-3 py-2 text-xs whitespace-nowrap text-muted-foreground">
                      <span className="block max-w-40 truncate" title={r.sheet}>
                        {r.sheet}
                      </span>
                      <span className="font-numeric tabular-nums">{rowText(r.row)}</span>
                    </td>
                    <th scope="row" className="min-w-48 px-3 py-2 text-left font-normal">
                      <span className="grid gap-0.5">
                        <span className="text-xs text-muted-foreground">
                          {i18n._(entityLabels[r.entity])}
                        </span>
                        <RecordName row={r} />
                      </span>
                    </th>
                    <td className="px-3 py-2">
                      <StatusChip status={r.status} />
                    </td>
                    <td className="px-3 py-2">{details(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {filtered.length > shown ? (
        <Button
          variant="outline"
          className="justify-self-center pointer-coarse:h-11"
          onClick={() => setShown((n) => n + PREVIEW_ROWS_PER_REVEAL)}
        >
          {t`Show more rows`}
        </Button>
      ) : null}
    </section>
  );
}

export function ObjectiveImportPage() {
  const { division } = routeApi.useSearch();
  const activeId = useActiveDivisionId();
  const divisionId = division ?? activeId;
  if (!divisionId) return <Navigate to="/division" replace />;
  return <ImportContent key={divisionId} divisionId={divisionId} />;
}

function ImportContent({ divisionId }: { divisionId: string }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const format = useFormat();
  const search = routeApi.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const access = useObjectiveAccess();
  const division = useDivisionDetail(divisionId);
  const thisYear = currentYear();
  const year = search.year ?? thisYear;
  const exportFile = useExportObjectivesFile(divisionId, year);
  const canImport = access.canManage(division.data);
  const areaLabel = useAreaLabel();
  const documentTitle = division.data
    ? [division.data.name, i18n._(title), areaLabel ? i18n._(areaLabel) : undefined]
        .filter(Boolean)
        .join(" – ")
    : undefined;

  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [fileProblem, setFileProblem] = useState<FileProblem | null>(null);
  const [monitoringNo, setMonitoringNo] = useState<number | undefined>(undefined);
  const [dragging, setDragging] = useState(false);
  const [templatePending, setTemplatePending] = useState(false);
  const [commitError, setCommitError] = useState<unknown>(null);
  const [committing, setCommitting] = useState(false);
  const [keptYear, setKeptYear] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const replacementLabels = useReplacementLabels();

  const params = {
    year,
    ...(monitoringNo !== undefined ? { monitoring_objective_no: monitoringNo } : {}),
  };

  const previewQuery = useQuery({
    queryKey: ["objective-import-preview", divisionId, selected?.seq ?? 0, year, monitoringNo],
    queryFn: ({ signal }) =>
      previewObjectiveImport(divisionId, (selected as Selected).file, params, { signal }),
    enabled: selected !== null,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  const preview: PreviewState = !selected
    ? { status: "idle" }
    : previewQuery.isPending
      ? { status: "loading" }
      : previewQuery.isError
        ? { status: "error", error: previewQuery.error }
        : { status: "done", result: previewQuery.data };
  const paramsKey = `${year}|${monitoringNo ?? ""}`;
  const replacements =
    preview.status === "done" ? replacementsOf(preview.result.rows, division.data) : [];
  const linkedCounts = useLinkedObjectiveCounts(divisionId, replacements);

  const commit = useIdempotentAction(
    (payload: { file: number; year: number; monitoring: number | null }, key: string) => {
      if (!selected) return Promise.reject(new Error("no file"));
      return commitObjectiveImport(divisionId, selected.file, params, { "Idempotency-Key": key });
    },
  );

  const choose = (file: File | undefined) => {
    if (!file) return;
    if (!isXlsx(file)) {
      setFileProblem("type");
      return;
    }
    if (file.size > API_MAX_UPLOAD_BYTES) {
      setFileProblem("size");
      return;
    }
    setFileProblem(null);
    setMonitoringNo(undefined);
    seq.current += 1;
    setSelected({ file, seq: seq.current });
  };

  const clearFile = () => {
    setSelected(null);
    setFileProblem(null);
    setCommitError(null);
    setMonitoringNo(undefined);
    if (inputRef.current) inputRef.current.value = "";
  };

  const downloadTemplate = async () => {
    if (templatePending) return;
    setTemplatePending(true);
    try {
      await downloadFile(getGetObjectiveImportTemplateUrl(divisionId), "import-template.xlsx");
    } catch (error) {
      showErrorToast(i18n, error);
    } finally {
      setTemplatePending(false);
    }
  };

  const confirm = async () => {
    if (!selected || committing) return;
    setConfirmOpen(false);
    setCommitting(true);
    setCommitError(null);
    try {
      const result = await commit({
        file: selected.seq,
        year,
        monitoring: monitoringNo ?? null,
      });
      await queryClient.invalidateQueries({
        predicate: (query) => {
          const key = query.queryKey[0];
          return (
            typeof key === "string" &&
            /^\/api\/v1\/(goals|objectives|kpis|projects|divisions|dashboard|people|tasks|me)\b/.test(
              key,
            )
          );
        },
      });
      const created = format.number(result.summary.entities.reduce((n, e) => n + e.create, 0));
      const updated = format.number(result.summary.entities.reduce((n, e) => n + e.update, 0));
      toast.add({
        type: "success",
        title: t`Import complete`,
        description: t`New ${created} · Updated ${updated}`,
      });
      void navigate({
        to: "/division",
        search: { year: result.year, division: search.division },
      });
    } catch (error) {
      setCommitError(error);
      if (isApiError(error) && error.status === 422) void previewQuery.refetch();
    } finally {
      setCommitting(false);
    }
  };

  const divisionName = division.data?.name;
  const frame = {
    title: i18n._(title),
    documentTitle,
    crumbs: [
      {
        label: divisionName ?? t`Objectives`,
        link: { to: "/division", search: { year, division: search.division } },
      },
    ],
    actions: (
      <Button
        variant="outline"
        onClick={() => void exportFile.run()}
        aria-busy={exportFile.pending || undefined}
        className={barActionSizeClass}
      >
        {exportFile.pending ? (
          <>
            <Loader2Icon
              aria-hidden="true"
              data-icon="inline-start"
              className="animate-spin motion-reduce:animate-none"
            />
            <span className="max-sm:sr-only">{t`Export Excel ${year}`}</span>
          </>
        ) : (
          <BarActionLabel icon={DownloadIcon} label={t`Export Excel ${year}`} />
        )}
      </Button>
    ),
  } satisfies Partial<PageFrameProps>;

  if (division.isError) {
    return (
      <PageFrame {...frame} width="form">
        <ErrorState
          error={division.error}
          title={t`Division couldn’t be loaded`}
          onRetry={() => void division.refetch()}
        />
      </PageFrame>
    );
  }

  const result = preview.status === "done" ? preview.result : null;
  const fileObjectives = result
    ? result.rows.filter((r) => r.entity === "objective" && r.sheet === "Visi Misi Objective")
    : [];
  const divisionMismatch = result ? result.issues.some((i) => i.code === DIVISION_MISMATCH) : false;
  const fileDivision = result?.file_division ?? null;
  const fileIssues = result
    ? result.issues.filter((i) => i.row === null && i.code !== DIVISION_MISMATCH)
    : [];
  const fileYear = result?.file_year ?? null;
  const yearMismatch = fileYear !== null && fileYear !== year;
  const yearChoiceKey = `${selected?.seq ?? 0}|${year}|${fileYear ?? ""}`;
  const yearUnconfirmed = yearMismatch && keptYear !== yearChoiceKey;
  const noChanges = result
    ? result.summary.entities.every((e) => e.create === 0 && e.update === 0)
    : false;
  const canCommit = (result?.summary.can_commit ?? false) && !yearUnconfirmed && !noChanges;
  const errorCount = result?.summary.error_count ?? 0;
  const warningCount = result?.summary.warning_count ?? 0;

  return (
    <PageFrame {...frame} bodyClassName="gap-6">
      {canImport === undefined ? (
        <>
          <SkeletonBlock className="h-80 w-full max-w-3xl rounded-lg" />
          <LoadingStatus />
        </>
      ) : canImport === false ? (
        <StatusBadge tone="neutral">{t`View only`}</StatusBadge>
      ) : (
        <>
          <section
            aria-labelledby="import-file-heading"
            className="grid max-w-3xl gap-4 rounded-lg border bg-card p-4 md:p-6"
          >
            <h2 id="import-file-heading" className="sr-only">
              {t`File`}
            </h2>
            <div className="flex flex-wrap items-end gap-3">
              <SelectField
                label={t`Year`}
                numeric
                className="w-28"
                value={String(year)}
                options={yearOptions(year).map((y) => ({ value: String(y), label: String(y) }))}
                onChange={(value) => {
                  const next = value ? Number(value) : thisYear;
                  void navigate({
                    to: ".",
                    search: (prev) => ({ ...prev, year: next === thisYear ? undefined : next }),
                    replace: true,
                  });
                }}
              />
              <Button
                variant="outline"
                onClick={() => void downloadTemplate()}
                aria-busy={templatePending || undefined}
                className="pointer-coarse:h-11"
              >
                {templatePending ? (
                  <Loader2Icon
                    aria-hidden="true"
                    data-icon="inline-start"
                    className="animate-spin motion-reduce:animate-none"
                  />
                ) : (
                  <FileSpreadsheetIcon aria-hidden="true" data-icon="inline-start" />
                )}
                {t`Download template`}
              </Button>
            </div>
            <input
              ref={inputRef}
              id={inputId}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => choose(e.target.files?.[0])}
            />
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                choose(e.dataTransfer.files[0]);
              }}
              className={cn(
                "grid justify-items-center gap-3 rounded-lg border border-dashed p-6 text-center",
                dragging && "border-primary bg-primary/5",
              )}
            >
              {selected ? (
                <div className="flex max-w-full flex-wrap items-center justify-center gap-2">
                  <FileSpreadsheetIcon aria-hidden="true" className="size-5 shrink-0" />
                  <span className="min-w-0 font-medium [overflow-wrap:anywhere]">
                    {selected.file.name}
                  </span>
                  <span className="font-numeric text-sm text-muted-foreground tabular-nums">
                    {format.number(selected.file.size / 1024, {
                      style: "unit",
                      unit: "kilobyte",
                      maximumFractionDigits: 0,
                    })}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={clearFile}
                    aria-label={t`Remove file`}
                    className="pointer-coarse:size-11"
                  >
                    <XIcon aria-hidden="true" />
                  </Button>
                </div>
              ) : null}
              <Button
                variant={selected ? "outline" : "default"}
                onClick={() => inputRef.current?.click()}
                className="pointer-coarse:h-11"
              >
                <UploadIcon aria-hidden="true" data-icon="inline-start" />
                {selected ? t`Choose another file` : t`Choose .xlsx file`}
              </Button>
              <span className="text-xs text-muted-foreground">
                <Trans>Max 10 MB · Or drop the file here</Trans>
              </span>
            </div>
            {fileProblem ? (
              <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
                <CircleAlertIcon aria-hidden="true" className="size-4 shrink-0" />
                {fileProblem === "type" ? t`.xlsx files only` : t`File exceeds 10 MB`}
              </p>
            ) : null}
            {fileObjectives.length > 1 || monitoringNo !== undefined ? (
              <Collapsible>
                <CollapsibleTrigger
                  render={<Button variant="ghost" className="group/more -ms-3" />}
                >
                  <ChevronRightIcon
                    aria-hidden="true"
                    data-icon="inline-start"
                    className="transition-[rotate] duration-150 group-aria-expanded/more:rotate-90 motion-reduce:transition-none rtl:-scale-x-100"
                  />
                  {t`More options`}
                </CollapsibleTrigger>
                <CollapsibleContent className="pt-3">
                  <SelectField
                    label={t`Objective for unmatched KPIs`}
                    className="w-96 max-w-full"
                    value={String(monitoringNo ?? 1)}
                    options={fileObjectives.map((o, i) => ({
                      value: String(i + 1),
                      label: `${i + 1}. ${o.name}`,
                    }))}
                    onChange={(value) => {
                      setCommitError(null);
                      setMonitoringNo(value ? Number(value) : undefined);
                    }}
                  />
                </CollapsibleContent>
              </Collapsible>
            ) : null}
          </section>

          {preview.status === "loading" ? (
            <div aria-busy="true" className="grid max-w-3xl gap-3">
              <SkeletonBlock className="h-40 w-full rounded-lg" />
              <LoadingStatus label={t`Checking the file…`} />
            </div>
          ) : null}
          {preview.status === "error" ? (
            <UploadError error={preview.error} titleText={t`The file couldn’t be checked`} />
          ) : null}
          {result && divisionMismatch ? (
            <DivisionMismatchAlert
              fileDivision={fileDivision}
              targetDivision={divisionName}
              announce
            />
          ) : null}
          {result ? (
            <section aria-labelledby="import-preview-heading" className="grid gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="import-preview-heading" className="font-heading text-lg font-semibold">
                  {t`Preview`}
                </h2>
                {errorCount > 0 ? (
                  <StatusBadge tone="danger" icon={CircleAlertIcon}>
                    <Plural value={errorCount} one="# error" other="# errors" />
                  </StatusBadge>
                ) : null}
                {warningCount > 0 ? (
                  <StatusBadge tone="warning" icon={AlertTriangleIcon}>
                    <Plural value={warningCount} one="# warning" other="# warnings" />
                  </StatusBadge>
                ) : null}
              </div>
              {fileDivision && !divisionMismatch ? (
                <p className="text-sm">
                  {t`Division in file`}{" "}
                  <span className="font-medium [overflow-wrap:anywhere]">{fileDivision}</span>
                </p>
              ) : null}
              {yearMismatch ? (
                <div
                  role="group"
                  aria-label={t`Year in file`}
                  className="flex flex-wrap items-center gap-3 text-sm"
                >
                  <span>
                    {t`Year in file`}{" "}
                    <span className="font-numeric font-medium tabular-nums">{fileYear}</span>
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="pointer-coarse:h-11"
                    onClick={() => {
                      const next = fileYear;
                      void navigate({
                        to: ".",
                        search: (prev) => ({
                          ...prev,
                          year: next === thisYear ? undefined : next,
                        }),
                        replace: true,
                      });
                    }}
                  >
                    {t`Use ${fileYear}`}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="pointer-coarse:h-11"
                    aria-pressed={!yearUnconfirmed}
                    onClick={() => setKeptYear(yearChoiceKey)}
                  >
                    {t`Keep ${year}`}
                  </Button>
                </div>
              ) : null}
              {result.summary.entities.length > 0 ? <SummaryTable result={result} /> : null}
              {replacements.length > 0 ? (
                <ReplacedStatements replacements={replacements} counts={linkedCounts} />
              ) : null}
              {fileIssues.length > 0 ? (
                <section aria-labelledby="import-issues-heading" className="grid max-w-3xl gap-2">
                  <h3 id="import-issues-heading" className="font-heading text-base font-semibold">
                    {t`File issues`}
                  </h3>
                  <ul className="grid gap-2 rounded-lg border bg-card p-3 text-sm">
                    {fileIssues.map((issue, i) => (
                      <IssueLine key={i} issue={issue} />
                    ))}
                  </ul>
                </section>
              ) : null}
              {result.rows.length > 0 ? (
                <RowsTable key={`${selected?.seq ?? 0}|${paramsKey}`} rows={result.rows} />
              ) : null}
              {commitError ? (
                <UploadError error={commitError} titleText={t`Import failed`} />
              ) : null}
              {confirmOpen ? (
                <Suspense fallback={null}>
                  <ConfirmDialog
                    open={confirmOpen}
                    onOpenChange={setConfirmOpen}
                    title={
                      replacements.length > 0
                        ? t`Replace vision and missions?`
                        : t`Import into another division?`
                    }
                    confirmLabel={
                      replacements.length > 0 ? t`Replace and import` : t`Import into ${year}`
                    }
                    pending={committing}
                    onConfirm={() => void confirm()}
                  >
                    {divisionMismatch ? (
                      <DivisionMismatchAlert
                        fileDivision={fileDivision}
                        targetDivision={divisionName}
                        announce={false}
                      />
                    ) : null}
                    {replacements.length > 0 ? (
                      <h3 className="text-sm text-muted-foreground">{t`Replaced text`}</h3>
                    ) : null}
                    <ul className="grid gap-1 text-sm empty:hidden">
                      {replacements.map((r) => {
                        const linked = r.missionId
                          ? replacementLabels.linked(linkedCounts.get(r.missionId))
                          : null;
                        return (
                          <li key={r.key} className="flex flex-wrap justify-between gap-x-3">
                            <span className="font-medium">{replacementLabels.name(r)}</span>
                            {linked ? (
                              <span className="font-numeric text-muted-foreground tabular-nums">
                                {linked}
                              </span>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </ConfirmDialog>
                </Suspense>
              ) : null}
              <div className="flex flex-wrap items-center gap-3 border-t pt-4">
                <Button
                  onClick={() => {
                    if (replacements.length > 0 || divisionMismatch) setConfirmOpen(true);
                    else void confirm();
                  }}
                  disabled={!canCommit}
                  variant={canCommit ? "default" : "secondary"}
                  aria-busy={committing || undefined}
                  className="pointer-coarse:h-11"
                >
                  {committing ? (
                    <Loader2Icon
                      aria-hidden="true"
                      data-icon="inline-start"
                      className="animate-spin motion-reduce:animate-none"
                    />
                  ) : canCommit ? (
                    <CheckIcon aria-hidden="true" data-icon="inline-start" />
                  ) : null}
                  {t`Import into ${year}`}
                </Button>
                {!result.summary.can_commit ? (
                  <span className="text-sm text-muted-foreground">
                    {t`The file still has errors`}
                  </span>
                ) : yearUnconfirmed ? (
                  <span className="text-sm text-muted-foreground">{t`Year not chosen`}</span>
                ) : noChanges ? (
                  <span className="text-sm text-muted-foreground">{t`No changes to import`}</span>
                ) : null}
              </div>
            </section>
          ) : null}
        </>
      )}
    </PageFrame>
  );
}
