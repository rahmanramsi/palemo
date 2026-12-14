// Route `/knowledge/$id/edit` (journey J-S6): metadata via PATCH /knowledge/{id} with If-Match,
// sending ONLY the fields the user changed; the body is a .docx edited in Wordcraft and uploaded
// with PUT /knowledge/{id}/document (If-Match; 412 → conflict dialog) (W3 lesson: compare with the baseline captured when the form opened, not
// with TanStack Form defaultValues, which follow refetched data). 412 → "Load latest version"
// keeps the user's input and uses the new version on the next save. The division is immutable.
import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";

import { isForbiddenError, isNotFoundError } from "@/api/client";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { Forbidden } from "@/app/access-pages";
import { useSession } from "@/app/session";
import { problemMessage } from "@/api/problem-messages";
import { formColumnClass } from "@/shared/forms/form-page";
import { buttonVariants } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import {
  DivisionField,
  KindField,
  SharesField,
  TitleField,
} from "@/features/knowledge/components/knowledge-fields";
import { KnowledgeNotFound } from "@/features/knowledge/components/knowledge-not-found";
import {
  KnowledgeDocumentField,
  useDocumentUpload,
} from "@/features/knowledge/components/knowledge-document-editor";
import {
  EditorSaveError,
  type SavedFile,
  type WordcraftHandle,
  type WordcraftSource,
} from "@/features/knowledge/components/wordcraft-editor";
import { documentFileName, fetchKnowledgeDocument } from "@/features/knowledge/document";
import { usePatchKnowledge, type KnowledgeChanges } from "@/features/knowledge/mutations";
import {
  fetchLatestKnowledge,
  isKnowledgeId,
  knowledgeEditRoute,
  useKnowledgeItem,
} from "@/features/knowledge/queries";
import {
  knowledgeFormSchema,
  sameShares,
  type KnowledgeFormValues,
} from "@/features/knowledge/schemas";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { BackLink } from "@/shared/components/back-link";
import { CancelLink } from "@/shared/forms/form-actions";
import { PageHeader } from "@/shared/components/page";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { RequiredNote } from "@/shared/forms/required";
import { SubmitButton } from "@/shared/forms/submit-button";
import {
  apiFormOptions,
  useApiFormErrors,
  useUnsavedChanges,
} from "@/shared/forms/use-api-form-errors";
import { canEdit } from "@/shared/lib/permissions";
import { DiscardChangesGuard } from "@/shared/overlays/discard-guard";
import { skipNextDiscardGuard } from "@/shared/overlays/use-overlay-param";
import { useRecordPageDocumentTitle } from "@/shared/detail/detail-nav";

const title = msg`Edit knowledge`;

function toFormValues(item: KnowledgeDetail): KnowledgeFormValues {
  return {
    division_id: item.division_id,
    kind: item.kind,
    title: item.title,
    body_markdown: item.body_markdown,
    shares: item.shares.map((s) => ({ type: s.type, id: s.id })),
  };
}

const encoder = new TextEncoder();

/**
 * What the editor opens: the stored .docx, or (no document yet) the old Markdown body imported by
 * Wordcraft and turned into a .docx on its first save (owner decision 2026-12-13; no server
 * conversion). Fixed for the life of the form: our own saves must not reopen the editor.
 */
function useEditorSource(item: KnowledgeDetail) {
  const [opened] = useState(() => ({
    hasDocument: item.document !== null,
    title: item.title,
    body: item.body_markdown,
    docm: item.document?.media_type.includes("macroEnabled") === true,
  }));
  const documentQuery = useQuery({
    queryKey: ["knowledge-document-bytes", item.id],
    queryFn: ({ signal }) => fetchKnowledgeDocument(item.id, signal),
    enabled: opened.hasDocument,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const [markdownSource] = useState<WordcraftSource>(() => ({
    name: documentFileName(opened.title, "md"),
    bytes: encoder.encode(opened.body),
    docxName: documentFileName(opened.title),
  }));
  if (!opened.hasDocument) return { source: markdownSource, error: null, retry: () => undefined };
  return {
    source: documentQuery.data
      ? {
          name: documentFileName(opened.title, opened.docm ? "docm" : "docx"),
          bytes: documentQuery.data,
        }
      : null,
    error: documentQuery.error,
    retry: () => void documentQuery.refetch(),
  };
}

function EditForm({ item }: { item: KnowledgeDetail }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { me } = useSession();
  const errors = useApiFormErrors();
  const { patch } = usePatchKnowledge();
  const documentUpload = useDocumentUpload({
    returnFocus: () => errors.formRef.current?.querySelector<HTMLElement>('button[type="submit"]'),
  });
  const editor = useRef<WordcraftHandle>(null);
  const editorSource = useEditorSource(item);
  // The editor has changes it hasn't handed over yet / a file it produced that isn't uploaded yet.
  const [docDirty, setDocDirty] = useState(false);
  const [unsaved, setUnsaved] = useState<SavedFile | null>(null);
  const [uploading, setUploading] = useState(false);
  // What the user saw when the form opened (see the header comment).
  const [baseline] = useState(() => toFormValues(item));
  const done = () => {
    skipNextDiscardGuard();
    void navigate({ to: "/knowledge/$id", params: { id: item.id } });
  };

  /** Upload one editor file; true when it is on the server. */
  const saveDocument = async (file: SavedFile): Promise<boolean> => {
    setUnsaved(file);
    setUploading(true);
    try {
      const saved = await documentUpload.upload(item.id, file, item.version);
      if (!saved) return false;
      setUnsaved(null);
      return true;
    } finally {
      setUploading(false);
    }
  };

  // Ctrl+S / Save inside the editor: upload now and stay.
  const onEditorSave = (file: SavedFile) => {
    errors.clear();
    saveDocument(file)
      .then((ok) => {
        if (ok) toast.add({ type: "success", title: t`Document saved` });
      })
      .catch((e: unknown) => {
        toast.add({ type: "error", title: i18n._(problemMessage(e)) });
      });
  };

  const form = useForm({
    ...apiFormOptions,
    defaultValues: toFormValues(item),
    validators: { onChange: knowledgeFormSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      const data: KnowledgeChanges = {};
      const titleText = value.title.trim();
      // Changed by the user AND different from the latest record (after "Load latest version"
      // untouched fields must not overwrite someone else's change).
      if (value.kind !== baseline.kind && value.kind !== item.kind) data.kind = value.kind;
      if (value.title !== baseline.title && titleText !== item.title) data.title = titleText;
      const current = item.shares.map((s) => ({ type: s.type, id: s.id }));
      if (!sameShares(value.shares, baseline.shares) && !sameShares(value.shares, current)) {
        data.shares = value.shares;
      }
      try {
        // `item` is the cached record: after "Load latest version" it carries the new version.
        if (Object.keys(data).length > 0) await patch(item, data);
        if (docDirty || unsaved) {
          const file = docDirty || !unsaved ? await editor.current!.requestSave() : unsaved;
          if (!(await saveDocument(file))) return;
        }
        toast.add({ type: "success", title: t`Knowledge saved` });
        done();
      } catch (e) {
        errors.handleError(form, e);
      }
    },
  });
  const formDirty = useUnsavedChanges(form, errors);
  const dirty = formDirty || docDirty || unsaved !== null;

  return (
    // pb-56: room below the last field, so the "Share with" list can open downward at full height
    // instead of flipping up over its label (it never flips; see share-target-picker).
    <ApiForm form={form} formRef={errors.formRef} className="grid max-w-6xl gap-6 pb-56">
      <DiscardChangesGuard dirty={dirty} />
      <RequiredNote />
      <FormErrorAlert
        title={
          errors.error instanceof EditorSaveError
            ? t`Document couldn’t be taken from the editor`
            : undefined
        }
        error={errors.error}
        unmappedFieldErrors={errors.unmappedFieldErrors}
        onLoadLatest={() => {
          errors.clear();
          void fetchLatestKnowledge(queryClient, item.id);
        }}
      />
      <div className={formColumnClass}>
        <form.Field name="division_id">
          {(field) => (
            <DivisionField field={field} options={[]} readOnlyName={item.division_name} />
          )}
        </form.Field>
        <form.Field name="kind">{(field) => <KindField field={field} />}</form.Field>
        <form.Field name="title">{(field) => <TitleField field={field} />}</form.Field>
      </div>
      {editorSource.error ? (
        <ErrorState
          title={t`Document couldn’t be loaded`}
          error={editorSource.error}
          onRetry={editorSource.retry}
        />
      ) : (
        <KnowledgeDocumentField
          source={editorSource.source}
          author={me?.user.name ?? ""}
          title={item.title}
          onSave={onEditorSave}
          onDirtyChange={setDocDirty}
          handleRef={editor}
        />
      )}
      <div className={formColumnClass}>
        <form.Field name="shares">
          {(field) => (
            <SharesField field={field} owningDivisionId={item.division_id} known={item.shares} />
          )}
        </form.Field>
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <CancelLink to="/knowledge/$id" params={{ id: item.id }}>
          {t`Cancel`}
        </CancelLink>
        <SubmitButton
          form={form}
          pendingLabel={t`Saving…`}
          {...(uploading || documentUpload.busy ? { disabled: true } : {})}
        >
          {t`Save knowledge`}
        </SubmitButton>
      </div>
      {documentUpload.dialog}
    </ApiForm>
  );
}

export function KnowledgeEditPage() {
  const { t } = useLingui();
  const { id } = knowledgeEditRoute.useParams();
  const query = useKnowledgeItem(id);
  useRecordPageDocumentTitle(query.data?.title, t`Edit`, t`Knowledge`);

  if (!isKnowledgeId(id) || isNotFoundError(query.error)) return <KnowledgeNotFound />;
  if (isForbiddenError(query.error))
    return <Forbidden embedded requestId={query.error.requestId} />;

  const header = (
    <>
      {/* IA-16: the parent (the article) above the <h1> in every state. */}
      <BackLink to="/knowledge/$id" params={{ id }}>
        {query.data?.title ?? t`Knowledge`}
      </BackLink>
      <PageHeader
        title={title}
        description={
          query.data ? (
            // Article titles can be long and unbroken: wrap anywhere, clamp, keep the full text.
            <span className="line-clamp-2 [overflow-wrap:anywhere]" title={query.data.title}>
              {query.data.title}
            </span>
          ) : undefined
        }
      />
    </>
  );
  if (query.data) {
    if (!canEdit(query.data)) {
      return (
        <div>
          {header}
          <EmptyState
            kind="no-data"
            title={t`View only`}
            action={
              <Link
                to="/knowledge/$id"
                params={{ id }}
                className={buttonVariants({ variant: "outline" })}
              >
                {t`Back to Knowledge`}
              </Link>
            }
          />
        </div>
      );
    }
    return (
      <div>
        {header}
        <EditForm item={query.data} />
      </div>
    );
  }
  if (query.error) {
    return (
      <div>
        {header}
        <ErrorState
          title={t`Knowledge couldn’t be loaded`}
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  }
  return (
    <div>
      {header}
      <div className="grid max-w-5xl gap-6" aria-hidden="true">
        <SkeletonBlock className="h-16 max-w-2xl rounded-lg" />
        <SkeletonBlock className="h-16 max-w-2xl rounded-lg" />
        <SkeletonBlock className="h-80 rounded-lg" />
      </div>
      <LoadingStatus />
    </div>
  );
}
