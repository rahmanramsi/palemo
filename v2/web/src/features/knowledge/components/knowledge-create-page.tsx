// Route `/knowledge/new` (journey J-S6): metadata, then the document in Wordcraft. Create = the
// editor's .docx, POST /knowledge (Idempotency-Key; a retry of the same payload reuses it), then
// PUT /knowledge/{id}/document. Division defaults to the user's own; with one writable division there
// is no picker. DiscardChangesGuard protects unsaved text.
import { useSession } from "@/app/session";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";
import { useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { KnowledgeKind } from "@/api/generated/model/knowledgeKind";
import { formColumnClass } from "@/shared/forms/form-page";
import { useKnowledgeAccess } from "@/features/knowledge/access";
import {
  DivisionField,
  KindField,
  SharesField,
  TitleField,
} from "@/features/knowledge/components/knowledge-fields";
import {
  KnowledgeDocumentField,
  useDocumentUpload,
} from "@/features/knowledge/components/knowledge-document-editor";
import {
  EditorSaveError,
  type WordcraftHandle,
  type WordcraftSource,
} from "@/features/knowledge/components/wordcraft-editor";
import { useCreateKnowledge } from "@/features/knowledge/mutations";
import { knowledgeFormSchema, type KnowledgeFormValues } from "@/features/knowledge/schemas";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { BackLink } from "@/shared/components/back-link";
import { CancelLink } from "@/shared/forms/form-actions";
import { PageHeader } from "@/shared/components/page";
import { recallListSearch } from "@/shared/lib/list-memory";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { RequiredNote } from "@/shared/forms/required";
import { SubmitButton } from "@/shared/forms/submit-button";
import {
  apiFormOptions,
  useApiFormErrors,
  useUnsavedChanges,
} from "@/shared/forms/use-api-form-errors";
import {
  defaultDivisionId,
  divisionsWhere,
  useDivisionLookup,
  type DivisionOption,
} from "@/shared/lookups/divisions";
import { DiscardChangesGuard } from "@/shared/overlays/discard-guard";
import { skipNextDiscardGuard } from "@/shared/overlays/use-overlay-param";

const title = msg`Create knowledge`;

/** A new document: an empty import, saved as a .docx by the editor right after it opens. */
const blankSource: WordcraftSource = {
  name: "Document.md",
  bytes: new Uint8Array(0),
  docxName: "Document.docx",
};

function CreateForm({
  divisions,
  defaultDivisionId,
}: {
  divisions: readonly DivisionOption[];
  defaultDivisionId: string;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const { me } = useSession();
  const errors = useApiFormErrors();
  const create = useCreateKnowledge();
  const documentUpload = useDocumentUpload({
    returnFocus: () => errors.formRef.current?.querySelector<HTMLElement>('button[type="submit"]'),
  });
  const editor = useRef<WordcraftHandle>(null);
  const [docDirty, setDocDirty] = useState(false);
  // Created already (the document upload failed after POST): the next submit only uploads.
  const created = useRef<KnowledgeDetail | null>(null);

  const form = useForm({
    ...apiFormOptions,
    defaultValues: {
      division_id: defaultDivisionId,
      kind: "guide" as KnowledgeKind,
      title: "",
      body_markdown: "",
      shares: [],
    } as KnowledgeFormValues,
    validators: { onChange: knowledgeFormSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      try {
        // The file first: an editor problem must not leave an empty item behind.
        const file = await editor.current!.requestSave();
        const item =
          created.current ??
          (await create({
            division_id: value.division_id,
            kind: value.kind,
            title: value.title.trim(),
            ...(value.shares.length > 0 ? { shares: value.shares } : {}),
          }));
        created.current = item;
        const saved = await documentUpload.upload(item.id, file, item.version);
        if (!saved) return;
        // No toast: the result is on screen (W-27, F-r4-069).
        skipNextDiscardGuard();
        void navigate({ to: "/knowledge/$id", params: { id: item.id } });
      } catch (e) {
        errors.handleError(form, e);
      }
    },
  });
  const formDirty = useUnsavedChanges(form, errors);
  const divisionId = useStore(form.store, (s) => s.values.division_id);
  const titleValue = useStore(form.store, (s) => s.values.title.trim());

  return (
    // pb-56: room below the last field, so the "Share with" list can open downward at full height
    // instead of flipping up over its label (it never flips; see share-target-picker).
    <ApiForm form={form} formRef={errors.formRef} className="grid max-w-6xl gap-6 pb-56">
      <DiscardChangesGuard dirty={formDirty || docDirty} />
      <RequiredNote />
      <FormErrorAlert
        title={
          errors.error instanceof EditorSaveError
            ? t`Document couldn’t be taken from the editor`
            : undefined
        }
        error={errors.error}
        unmappedFieldErrors={errors.unmappedFieldErrors}
      />
      <div className={formColumnClass}>
        <form.Field
          name="division_id"
          listeners={{
            // The owning division can always read; it can't also be a share (API: not_allowed).
            onChange: ({ value }) => {
              const shares = form.getFieldValue("shares");
              if (shares.some((s) => s.type === "division" && s.id === value)) {
                form.setFieldValue(
                  "shares",
                  shares.filter((s) => !(s.type === "division" && s.id === value)),
                );
              }
            },
          }}
        >
          {(field) => <DivisionField field={field} options={divisions} />}
        </form.Field>
        <form.Field name="kind">{(field) => <KindField field={field} />}</form.Field>
        <form.Field name="title">{(field) => <TitleField field={field} />}</form.Field>
      </div>
      <KnowledgeDocumentField
        source={blankSource}
        author={me?.user.name ?? ""}
        title={titleValue || t`Document`}
        // Ctrl+S in the editor = "Create knowledge".
        onSave={() => void form.handleSubmit()}
        onDirtyChange={setDocDirty}
        handleRef={editor}
      />
      <div className={formColumnClass}>
        <form.Field name="shares">
          {(field) => <SharesField field={field} owningDivisionId={divisionId} />}
        </form.Field>
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <CancelLink to="/knowledge">{t`Cancel`}</CancelLink>
        <SubmitButton form={form} pendingLabel={t`Creating…`}>
          {t`Create knowledge`}
        </SubmitButton>
      </div>
      {documentUpload.dialog}
    </ApiForm>
  );
}

export function KnowledgeCreatePage() {
  const { t } = useLingui();
  const access = useKnowledgeAccess();
  const { me } = useSession();
  const divisions = useDivisionLookup();

  const header = (
    <div className="grid gap-2">
      <BackLink to="/knowledge" search={recallListSearch("/knowledge", {})} className="mb-0">
        {t`Knowledge`}
      </BackLink>
      <PageHeader title={title} />
    </div>
  );

  if (!access.canWrite) {
    return (
      <div>
        {header}
        <EmptyState
          kind="no-data"
          title={t`Not in a division`}
          description={t`Ask an admin to add you to a division`}
        />
      </div>
    );
  }
  if (divisions.isPending) {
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
  if (!divisions.data) {
    return (
      <div>
        {header}
        <ErrorState error={divisions.error} onRetry={() => void divisions.refetch()} />
      </div>
    );
  }

  // `Division.permissions.can_create_knowledge` (display only; POST /knowledge re-checks).
  const options = divisionsWhere(divisions.data.options, "can_create_knowledge");
  if (options.length === 0) {
    return (
      <div>
        {header}
        <EmptyState
          kind="no-data"
          title={t`Not in a division`}
          description={t`Ask an admin to add you to a division`}
        />
      </div>
    );
  }
  const defaultDivision = defaultDivisionId(options, me);

  return (
    <div>
      {header}
      <CreateForm divisions={options} defaultDivisionId={defaultDivision} />
    </div>
  );
}
