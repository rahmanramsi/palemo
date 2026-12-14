// Division › Import objectives `/division/import?division=&year=` (PLAN §4, J-V0; contract-web.md
// §C): template download, .xlsx upload (≤ 10 MiB, checked here before the upload), server preview
// (dry run) per entity and row with status New/Updated/Unchanged/Error and issues (sheet/row/
// column, the API's message as-is), the division named in the file (`file_division`; a
// `division_mismatch` warning above the preview and in the confirmation, never blocking), changed
// names as "previous → new" (`previous_name`), confirm (all or nothing, Idempotency-Key per file + params),
// then Division › Objectives of that year. "Export Excel" is the page's header action. The route
// component is code-split (autoCodeSplitting); nothing here parses xlsx on the client.
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Plural, Trans, useLingui } from "@lingui/react/macro";

import { useAreaLabel } from "@/app/shell/use-page-title";
import { useRecordPageDocumentTitle } from "@/shared/detail/detail-nav";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Navigate, useNavigate } from "@tanstack/react-router";
import {
  AlertTriangleIcon,
  CheckIcon,
  CircleAlertIcon,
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
import { toast } from "@/components/ui/toast-manager";
import { auditFieldLabels } from "@/features/audit/field-labels";
import {
  ReplacedStatements,
  replacementsOf,
  useLinkedObjectiveCounts,
  useReplacementLabels,
} from "@/features/objective-import/components/replaced-statements";
import { useExportObjectivesFile } from "@/features/objective-import/export";
import { useObjectiveAccess } from "@/features/objectives/access";
import { useDivisionDetail } from "@/features/objectives/queries";
import { currentYear, yearOptions } from "@/features/objectives/year";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { RequestIdCopy } from "@/shared/async/request-id";
import { BackLink } from "@/shared/components/back-link";
import { PageHeader } from "@/shared/components/page";
import { StatusBadge, type StatusTone } from "@/shared/display/status-badge";
import { SelectField } from "@/shared/forms/select-field";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";
import { downloadFile } from "@/shared/lib/download";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const ConfirmDialog = lazyWithRetry(() => import("@/shared/overlays/confirm-dialog"));

const routeApi = getRouteApi("/_app/division/import");
const title = msg`Import objectives`;

/** API limit of the upload (10 MiB). */
const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** Rows shown at first and per "Show more" (the file may hold thousands). */
const ROW_STEP = 100;

const entityLabels: Record<ImportEntity, MessageDescriptor> = {
  vision: msg`Vision`,
  mission: msg`Mission`,
  objective: msg`Objective`,
  kpi: msg`KPI`,
  task: msg`Task`,
  checkin: msg`Check-in`,
};

const statusLabels: Record<ImportRowStatus, MessageDescriptor> = {
  create: msg`New`,
  update: msg`Updated`,
  unchanged: msg`Unchanged`,
  error: msg`Error`,
};

const statusTone: Record<ImportRowStatus, StatusTone> = {
  create: "info",
  update: "at_risk",
  unchanged: "neutral",
  error: "danger",
};

const statusIcon = {
  create: PlusIcon,
  update: PencilIcon,
  unchanged: CheckIcon,
  error: CircleAlertIcon,
} as const;

/** Upload problems found before sending (wrong type, too large). */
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

/** Readable message for an upload/preview/commit failure (413/415 named for files). */
function uploadErrorMessage(error: unknown): MessageDescriptor {
  if (isApiError(error) && error.status === 413) return msg`The file is larger than 10 MB.`;
  if (isApiError(error) && error.status === 415) return msg`Upload an .xlsx file.`;
  return problemMessage(error);
}

function UploadError({ error, titleText }: { error: unknown; titleText: string }) {
  const { i18n } = useLinguiRuntime();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, [error]);
  return (
    <Alert ref={ref} tabIndex={-1} variant="destructive" role="alert" className="outline-none">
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

/** "Sheet KPI Detail · Row 5 · Column F" from whatever the API located. */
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
          className="mt-0.5 size-4 shrink-0 text-status-at-risk"
        />
      )}
      <span className="grid min-w-0 gap-0.5">
        <span className="[overflow-wrap:anywhere]">
          <span className="sr-only">{error ? t`Error` : t`Warning`}: </span>
          {issue.message}
        </span>
        {showPlace ? <IssuePlace issue={issue} /> : null}
      </span>
    </li>
  );
}

/** The row's record; a renamed one (`previous_name`, update rows) as "previous → new". */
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

/** Code of the file-level warning: the file names another division (never blocks the commit). */
const DIVISION_MISMATCH = "division_mismatch";

/**
 * Warning for `division_mismatch`: the division named in the file and the target division.
 * `announce`: on the page it is an alert (appears with the preview); in the dialog it is part of
 * the dialog's content.
 */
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
      className="border-status-at-risk/50 *:[svg]:text-status-at-risk"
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

/** Entity × status counts (`summary.entities`) as a small table. */
function SummaryTable({ result }: { result: ObjectiveImport }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const format = useFormat();
  const num = (n: number) =>
    n === 0 ? <span className="text-muted-foreground">0</span> : format.number(n);
  return (
    <div className="relative overflow-x-auto rounded-xl border bg-card">
      <table className="w-full text-sm">
        <caption className="sr-only">{t`Rows per record type`}</caption>
        <thead>
          <tr className="border-b text-xs text-muted-foreground">
            <th scope="col" className="px-3 py-2 text-left font-medium">
              {t`Record`}
            </th>
            {(["create", "update", "unchanged", "error"] as const).map((s) => (
              <th key={s} scope="col" className="px-2 py-2 text-right font-medium sm:px-3">
                {i18n._(statusLabels[s])}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="font-numeric tabular-nums">
          {result.summary.entities.map((e) => (
            <tr key={e.entity} className="border-b last:border-b-0">
              <th scope="row" className="px-3 py-2 text-left font-normal">
                {i18n._(entityLabels[e.entity])}
              </th>
              <td className="px-2 py-2 text-right sm:px-3">{num(e.create)}</td>
              <td className="px-2 py-2 text-right sm:px-3">{num(e.update)}</td>
              <td className="px-2 py-2 text-right sm:px-3">{num(e.unchanged)}</td>
              <td
                className={cn(
                  "px-2 py-2 text-right sm:px-3",
                  e.error > 0 && "font-semibold text-destructive",
                )}
              >
                {num(e.error)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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
  const [shown, setShown] = useState(ROW_STEP);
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
  const options: { value: RowFilter; label: string }[] = [
    ...(["error", "create", "update", "unchanged"] as const).map((s) => {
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
            setShown(ROW_STEP);
          }}
        />
      </div>
      {visible.length === 0 ? (
        <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
          {t`No rows`}
        </p>
      ) : (
        <>
          {/* Phones: one card per row (UX §9.6); md+: the table. */}
          <ul className="grid gap-2 md:hidden">
            {visible.map((r) => (
              <li
                key={`${r.sheet}:${r.row}:${r.entity}:${r.key}`}
                className="grid gap-2 rounded-xl border bg-card p-3 text-sm"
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
                  {r.sheet} · <span className="font-numeric tabular-nums">{rowText(r.row)}</span>
                </span>
                {details(r)}
              </li>
            ))}
          </ul>
          <div className="relative hidden overflow-x-auto rounded-xl border bg-card md:block">
            <table className="w-full text-sm">
              <caption className="sr-only">{t`Rows of the file`}</caption>
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th scope="col" className="px-3 py-2 text-left font-medium whitespace-nowrap">
                    {t`Sheet and row`}
                  </th>
                  <th scope="col" className="px-3 py-2 text-left font-medium">
                    {t`Record`}
                  </th>
                  <th scope="col" className="px-3 py-2 text-left font-medium">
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
          onClick={() => setShown((n) => n + ROW_STEP)}
        >
          {t`Show more rows`}
        </Button>
      ) : null}
    </section>
  );
}

export function ObjectiveImportPage() {
  const search = routeApi.useSearch();
  if (!search.division) return <Navigate to="/division" replace />;
  return <ImportContent key={search.division} divisionId={search.division} />;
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
  // "‹division› – Import objectives – ‹area›" like the other division pages (D-18).
  const areaLabel = useAreaLabel();
  useRecordPageDocumentTitle(
    division.data?.name,
    i18n._(title),
    areaLabel ? i18n._(areaLabel) : undefined,
  );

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
  // The file's year differs from the chosen year: import stays blocked until the user picks one
  // ("Use ‹file year›" or "Keep ‹year›"), so a 2027 plan is never imported into 2026 by one tap.
  const [keptYear, setKeptYear] = useState<string | null>(null);
  // Vision/missions would be overwritten: "Import into ‹year›" asks first (F1).
  const [confirmOpen, setConfirmOpen] = useState(false);
  const replacementLabels = useReplacementLabels();

  const params = {
    year,
    ...(monitoringNo !== undefined ? { monitoring_objective_no: monitoringNo } : {}),
  };

  // Preview whenever the file or the parameters change (a dry run: safe to repeat). Its own key
  // (not under /api/v1): the file is part of it through `seq`; never refetched in the background.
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

  // One Idempotency-Key per file + parameters (a new key when either changes).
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
    if (file.size > MAX_FILE_BYTES) {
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
      toast.add({ type: "error", title: i18n._(problemMessage(error)) });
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
      // Everything under the division may have changed: objectives, KPIs, tasks, check-ins,
      // missions, dashboards.
      await queryClient.invalidateQueries({
        predicate: (query) => {
          const key = query.queryKey[0];
          return (
            typeof key === "string" &&
            /^\/api\/v1\/(objectives|kpis|divisions|dashboard|tasks|me)\b/.test(key)
          );
        },
      });
      const created = format.number(result.rows.filter((r) => r.status === "create").length);
      const updated = format.number(result.rows.filter((r) => r.status === "update").length);
      toast.add({
        type: "success",
        title: t`Import complete`,
        description: t`New ${created} · Updated ${updated}`,
      });
      void navigate({
        to: "/division",
        search: { division: divisionId, year: result.year === thisYear ? undefined : result.year },
      });
    } catch (error) {
      setCommitError(error);
      // The data may have changed since the preview (e.g. 422 import_has_errors): check again.
      if (isApiError(error) && error.status === 422) void previewQuery.refetch();
    } finally {
      setCommitting(false);
    }
  };

  const divisionName = division.data?.name;
  const header = (
    <>
      <BackLink to="/division" search={{ division: divisionId, year: search.year }}>
        {divisionName ?? t`Objectives`}
      </BackLink>
      <PageHeader
        title={title}
        eyebrow={divisionName}
        actions={
          <Button
            variant="outline"
            onClick={() => void exportFile.run()}
            aria-busy={exportFile.pending || undefined}
            className="pointer-coarse:h-11"
          >
            {exportFile.pending ? (
              <Loader2Icon
                aria-hidden="true"
                data-icon="inline-start"
                className="animate-spin motion-reduce:animate-none"
              />
            ) : (
              <DownloadIcon aria-hidden="true" data-icon="inline-start" />
            )}
            {t`Export Excel ${year}`}
          </Button>
        }
      />
    </>
  );

  if (division.isError) {
    return (
      <div>
        {header}
        <ErrorState
          error={division.error}
          title={t`Division couldn’t be loaded`}
          onRetry={() => void division.refetch()}
        />
      </div>
    );
  }

  const result = preview.status === "done" ? preview.result : null;
  // Objectives of the file in order: the choices of "Objective for unmatched KPIs" (R9).
  const fileObjectives = result
    ? result.rows.filter((r) => r.entity === "objective" && r.sheet === "Visi Misi Objective")
    : [];
  // `division_mismatch` has its own warning above the preview.
  const divisionMismatch = result ? result.issues.some((i) => i.code === DIVISION_MISMATCH) : false;
  const fileDivision = result?.file_division ?? null;
  const fileIssues = result
    ? result.issues.filter((i) => i.row === null && i.code !== DIVISION_MISMATCH)
    : [];
  const fileYear = result?.file_year ?? null;
  const yearMismatch = fileYear !== null && fileYear !== year;
  const yearChoiceKey = `${selected?.seq ?? 0}|${year}|${fileYear ?? ""}`;
  const yearUnconfirmed = yearMismatch && keptYear !== yearChoiceKey;
  // Every row unchanged: confirming would write nothing.
  const noChanges = result
    ? result.summary.entities.every((e) => e.create === 0 && e.update === 0)
    : false;
  const canCommit = (result?.summary.can_commit ?? false) && !yearUnconfirmed && !noChanges;
  const errorCount = result?.summary.error_count ?? 0;
  const warningCount = result?.summary.warning_count ?? 0;

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6">
      <div>{header}</div>
      {canImport === undefined ? (
        <>
          <SkeletonBlock className="h-64 w-full rounded-xl" />
          <LoadingStatus />
        </>
      ) : canImport === false ? (
        <StatusBadge tone="neutral">{t`View only`}</StatusBadge>
      ) : (
        <>
          <section
            aria-labelledby="import-file-heading"
            className="grid gap-4 rounded-xl border bg-card p-4 md:p-6"
          >
            <h2 id="import-file-heading" className="font-heading text-lg font-semibold">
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
                "grid justify-items-center gap-3 rounded-xl border-2 border-dashed p-6 text-center",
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
              ) : (
                <UploadIcon aria-hidden="true" className="size-6 text-muted-foreground" />
              )}
              <Button
                variant={selected ? "outline" : "default"}
                onClick={() => inputRef.current?.click()}
                className="pointer-coarse:h-11"
              >
                <UploadIcon aria-hidden="true" data-icon="inline-start" />
                {selected ? t`Choose another file` : t`Choose .xlsx file`}
              </Button>
              <span className="text-xs text-muted-foreground">
                <Trans>.xlsx · Max 10 MB · Or drop the file here</Trans>
              </span>
            </div>
            {fileProblem ? (
              <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
                <CircleAlertIcon aria-hidden="true" className="size-4 shrink-0" />
                {fileProblem === "type"
                  ? t`Upload an .xlsx file.`
                  : t`The file is larger than 10 MB.`}
              </p>
            ) : null}
            {fileObjectives.length > 1 || monitoringNo !== undefined ? (
              <details className="group">
                <summary className="w-fit cursor-pointer text-sm font-medium underline-offset-4 hover:underline">
                  {t`More options`}
                </summary>
                <div className="mt-3">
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
                </div>
              </details>
            ) : null}
          </section>

          {preview.status === "loading" ? (
            <div aria-busy="true" className="grid gap-3">
              <SkeletonBlock className="h-40 w-full rounded-xl" />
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
                  <StatusBadge tone="at_risk" icon={AlertTriangleIcon}>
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
                <section aria-labelledby="import-issues-heading" className="grid gap-2">
                  <h3 id="import-issues-heading" className="font-heading text-base font-semibold">
                    {t`File issues`}
                  </h3>
                  <ul className="grid gap-2 rounded-xl border bg-card p-3 text-sm">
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
                  // Blocked: a muted button, not a faded green one that still reads as active.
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
                    {t`Fix the errors in the file, then choose it again`}
                  </span>
                ) : yearUnconfirmed ? (
                  <span className="text-sm text-muted-foreground">{t`Choose the year first`}</span>
                ) : noChanges ? (
                  <span className="text-sm text-muted-foreground">{t`No changes to import`}</span>
                ) : null}
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
