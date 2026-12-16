import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useMutation } from "@tanstack/react-query";
import { BookOpenIcon, LinkIcon, PaperclipIcon } from "lucide-react";
import { Suspense, useId, useState, type KeyboardEvent } from "react";

import { isApiError } from "@/api/errors";
import { fieldErrorMessage } from "@/api/field-messages";
import type { Kpi } from "@/api/generated/model/kpi";
import type { KpiCheckin } from "@/api/generated/model/kpiCheckin";
import type { KpiEvidence } from "@/api/generated/model/kpiEvidence";
import type { KpiEvidenceLinkInput } from "@/api/generated/model/kpiEvidenceLinkInput";
import { problemMessage } from "@/api/problem-messages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  EvidenceItem,
  EvidenceLinkRow,
  ExternalEvidenceLink,
} from "@/features/objectives/components/evidence-item";
import type { EvidenceDraft } from "@/features/objectives/evidence-draft";
import {
  addEvidenceLink,
  EVIDENCE_MAX,
  EVIDENCE_TITLE_MAX,
  EVIDENCE_URL_MAX,
  evidenceFilesUrl,
  fallbackEvidenceRules,
  removeEvidence,
  useCheckinEvidence,
  useRefreshEvidence,
} from "@/features/objectives/evidence";
import { ErrorState } from "@/shared/async/error-state";
import { HelpPopover } from "@/shared/display/help-popover";
import { useIdempotencyKey } from "@/shared/forms/use-idempotency-key";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { safeExternalUrl } from "@/shared/lib/safe-url";
import { RequiredMark } from "@/shared/forms/required";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";
import { UploadButton, UploadEntryList } from "@/shared/uploads/upload-parts";

const KnowledgeLinkPicker = lazyWithRetry(
  () => import("@/features/knowledge/links/knowledge-link-picker"),
);

type Adding = "link" | "knowledge" | null;

function useLinkErrorText() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  return (error: unknown): string => {
    if (error === "invalid_url") return t`Enter a link starting with http:// or https://`;
    if (isApiError(error)) {
      const field = error.errors.find((e) => e.field === "url" || e.field === "title");
      if (field) return i18n._(fieldErrorMessage(field.code));
    }
    return i18n._(problemMessage(error));
  };
}

function stopEnter(event: KeyboardEvent<HTMLInputElement>, submit: () => void) {
  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
  event.preventDefault();
  submit();
}

function EvidenceLinkForm({
  onAdd,
  onCancel,
}: {
  onAdd: (input: KpiEvidenceLinkInput, label: string) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useLingui();
  const id = useId();
  const errorText = useLinkErrorText();
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const submit = () => {
    if (busy) return;
    const href = safeExternalUrl(url.trim());
    if (!href) {
      setError("invalid_url");
      document.getElementById(`${id}-url`)?.focus();
      return;
    }
    const label = title.trim();
    setBusy(true);
    setError(null);
    onAdd({ kind: "url", url: url.trim(), ...(label ? { title: label } : {}) }, label || href)
      .then(onCancel, (e: unknown) => setError(e))
      .finally(() => setBusy(false));
  };
  return (
    <div className="grid gap-2 rounded-lg border p-3" data-slot="evidence-link-form">
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-url`}>{t`Link`}</Label>
        <Input
          id={`${id}-url`}
          type="url"
          inputMode="url"
          autoComplete="url"
          autoFocus
          placeholder="https://"
          maxLength={EVIDENCE_URL_MAX}
          value={url}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => {
            setUrl(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => stopEnter(e, submit)}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-title`}>{t`Label (optional)`}</Label>
        <Input
          id={`${id}-title`}
          maxLength={EVIDENCE_TITLE_MAX}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => stopEnter(e, submit)}
        />
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {errorText(error)}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t`Cancel`}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          aria-disabled={busy || undefined}
          onClick={submit}
        >
          {t`Add link`}
        </Button>
      </div>
    </div>
  );
}

function DraftLinks({ draft }: { draft: EvidenceDraft }) {
  const { t } = useLingui();
  const errorText = useLinkErrorText();
  if (draft.links.length === 0 && draft.staged.length === 0) return null;
  return (
    <ul className="grid divide-y" aria-label={t`Evidence to add`}>
      {draft.staged.map((file) => (
        <li key={file.fileId}>
          <EvidenceLinkRow
            icon={PaperclipIcon}
            name={file.name}
            onDelete={() => draft.removeStaged(file.fileId)}
          >
            <span className="truncate font-medium">{file.name}</span>
          </EvidenceLinkRow>
        </li>
      ))}
      {draft.links.map((link) => (
        <li key={link.id}>
          <EvidenceLinkRow
            icon={link.input.kind === "knowledge" ? BookOpenIcon : LinkIcon}
            name={link.label}
            onDelete={() => draft.removeLink(link.id)}
            status={
              link.error ? (
                <span className="text-xs text-destructive">{errorText(link.error)}</span>
              ) : null
            }
          >
            {link.input.kind === "url" && link.input.url ? (
              <ExternalEvidenceLink url={link.input.url} title={link.input.title ?? null} />
            ) : (
              <span className="truncate font-medium">{link.label}</span>
            )}
          </EvidenceLinkRow>
        </li>
      ))}
    </ul>
  );
}

function SavedEvidence({
  kpiId,
  checkin,
  items,
  canEdit,
}: {
  kpiId: string;
  checkin: KpiCheckin;
  items: readonly KpiEvidence[];
  canEdit: boolean;
}) {
  const { t } = useLingui();
  const refresh = useRefreshEvidence(kpiId);
  const [removing, setRemoving] = useState<KpiEvidence | null>(null);
  const [error, setError] = useState<unknown>(null);
  const remove = useMutation({
    mutationFn: (evidence: KpiEvidence) => removeEvidence(kpiId, checkin.id, evidence.id),
    onSettled: () => refresh(checkin.id),
  });
  const { i18n } = useLinguiRuntime();
  if (items.length === 0) return null;
  const removingName =
    removing?.file?.name ?? removing?.title ?? removing?.url ?? removing?.knowledge?.title ?? "";
  return (
    <>
      <ul className="grid divide-y" data-slot="checkin-evidence-list">
        {items.map((evidence) => (
          <li key={evidence.id}>
            <EvidenceItem
              kpiId={kpiId}
              evidence={evidence}
              onDelete={canEdit ? setRemoving : undefined}
            />
          </li>
        ))}
      </ul>
      {removing ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setRemoving(null);
              setError(null);
            }
          }}
          title={removingName ? t`Remove ${removingName}?` : t`Remove evidence?`}
          confirmLabel={t`Remove`}
          destructive
          pending={remove.isPending}
          onConfirm={() =>
            remove.mutate(removing, {
              onSuccess: () => setRemoving(null),
              onError: (e) => setError(e),
            })
          }
        >
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {i18n._(problemMessage(error))}
            </p>
          ) : null}
        </ConfirmDialog>
      ) : null}
    </>
  );
}

export function CheckinEvidence({
  kpi,
  checkin,
  draft,
  missing = false,
}: {
  kpi: Kpi;
  checkin: KpiCheckin | null;
  draft: EvidenceDraft;
  missing?: boolean;
}) {
  const { t } = useLingui();
  const headingId = useId();
  const [adding, setAdding] = useState<Adding>(null);
  const linkKeys = useIdempotencyKey();
  const refresh = useRefreshEvidence(kpi.id);
  const query = useCheckinEvidence(kpi.id, checkin?.id ?? "", checkin !== null);
  const list = checkin ? query.data : undefined;
  const saved = list?.items ?? [];
  const rules = list?.limits ?? fallbackEvidenceRules;
  const max = list?.limits.max_files ?? EVIDENCE_MAX;
  const canEdit = checkin ? (list?.can_edit ?? false) : kpi.permissions?.can_checkin === true;
  const total = saved.length + draft.count;
  const full = total >= max;
  const label = t`Evidence`;

  const addLink = async (input: KpiEvidenceLinkInput, text: string) => {
    if (!checkin) {
      draft.addLink(input, text);
      return;
    }
    await addEvidenceLink(kpi.id, checkin.id, input, linkKeys.keyFor(input));
    linkKeys.reset();
    await refresh(checkin.id);
  };

  const excludeKnowledge = [
    ...saved.flatMap((e) => (e.knowledge ? [e.knowledge.id] : [])),
    ...draft.links.flatMap((l) => (l.input.knowledge_id ? [l.input.knowledge_id] : [])),
  ];

  return (
    <section aria-labelledby={headingId} className="grid gap-2" data-slot="checkin-evidence">
      <div className="flex flex-wrap items-center gap-1">
        <h3 id={headingId} className="text-sm font-medium">
          {label}
          {kpi.evidence_required ? (
            <>
              {" "}
              <RequiredMark />
            </>
          ) : null}
        </h3>
        <HelpPopover label={label}>
          {kpi.evidence_required
            ? t`Results of the work, not proof of activity. This KPI needs at least one item for every actual.`
            : t`Results of the work, not proof of activity.`}
        </HelpPopover>
        {total > 0 ? (
          <span className="font-numeric ms-1 text-xs text-muted-foreground tabular-nums">
            {total}/{max}
          </span>
        ) : null}
      </div>
      {missing ? (
        <p role="alert" className="text-sm text-destructive" data-slot="evidence-missing">
          {t`Add at least one evidence item.`}
        </p>
      ) : null}
      {checkin && query.error ? (
        <ErrorState
          title={t`Evidence couldn’t be loaded`}
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      ) : null}
      {checkin ? (
        <SavedEvidence kpiId={kpi.id} checkin={checkin} items={saved} canEdit={canEdit} />
      ) : null}
      <DraftLinks draft={draft} />
      <UploadEntryList
        entries={draft.files.entries}
        rules={rules}
        onRetry={draft.files.retry}
        onRemove={draft.files.remove}
      />
      {canEdit && adding === "link" ? (
        <EvidenceLinkForm onAdd={addLink} onCancel={() => setAdding(null)} />
      ) : null}
      {canEdit && adding === "knowledge" ? (
        <Suspense fallback={null}>
          <KnowledgeLinkPicker
            divisionId={kpi.division_id}
            excludeIds={excludeKnowledge}
            onPick={async (knowledgeId, title) => {
              await addLink({ kind: "knowledge", knowledge_id: knowledgeId }, title);
              setAdding(null);
            }}
            onCancel={() => setAdding(null)}
          />
        </Suspense>
      ) : null}
      {canEdit && !full && adding === null ? (
        <div className="flex flex-wrap gap-2">
          <UploadButton
            rules={rules}
            label={t`Add file`}
            icon={<PaperclipIcon aria-hidden="true" data-icon="inline-start" />}
            onFiles={(files) => {
              draft.files.add(files, rules, max - saved.length - draft.links.length);
              if (checkin) void draft.files.run(evidenceFilesUrl(kpi.id, checkin.id));
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="pointer-coarse:h-11"
            onClick={() => setAdding("link")}
          >
            <LinkIcon aria-hidden="true" data-icon="inline-start" />
            {t`Add link`}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="pointer-coarse:h-11"
            onClick={() => setAdding("knowledge")}
          >
            <BookOpenIcon aria-hidden="true" data-icon="inline-start" />
            {t`Add knowledge`}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
