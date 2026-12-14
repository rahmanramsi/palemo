// Division, kind, title and sharing fields of the knowledge editor (lazy editor chunk only).
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useStore, type AnyFieldApi } from "@tanstack/react-form";

import type { KnowledgeShare } from "@/api/generated/model/knowledgeShare";
import type { KnowledgeShareInput } from "@/api/generated/model/knowledgeShareInput";
import { Input } from "@/components/ui/input";
import {
  knowledgeKindDescriptions,
  knowledgeKindLabels,
  knowledgeKindOptions,
} from "@/features/knowledge/labels";
import { SHARES_MAX, TITLE_MAX } from "@/features/knowledge/schemas";
import { FormField } from "@/shared/forms/form-field";
import { SelectControl } from "@/shared/forms/select-field";
import { DivisionSelectControl } from "@/shared/pickers/division-select";
import { ShareTargetPicker } from "@/features/knowledge/components/share-target-picker";
import type { DivisionOption } from "@/shared/lookups/divisions";

/** Owning division: a select when there is a choice, plain text otherwise (and on edit). */
export function DivisionField({
  field,
  options,
  readOnlyName,
}: {
  field: AnyFieldApi;
  options: readonly DivisionOption[];
  /** Edit: the division can't change (immutable in the contract). */
  readOnlyName?: string | undefined;
}) {
  const { t } = useLingui();
  const value = useStore(field.store, (s) => String(s.value ?? ""));
  const fixed = readOnlyName ?? (options.length === 1 ? options[0]?.name : undefined);
  if (fixed !== undefined) {
    return (
      <div className="grid gap-1 text-sm">
        <span className="font-medium">{t`Division`}</span>
        <span>{fixed}</span>
      </div>
    );
  }
  return (
    <FormField
      choice
      field={field}
      label={t`Division`}
      required
      description={t`Visible to division members`}
    >
      {(control) => (
        <DivisionSelectControl
          {...control}
          permission="can_create_knowledge"
          value={value || undefined}
          placeholder={t`Choose a division`}
          onValueChange={(next) => field.handleChange(next ?? "")}
          onBlur={field.handleBlur}
        />
      )}
    </FormField>
  );
}

export function KindField({ field }: { field: AnyFieldApi }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const value = useStore(field.store, (s) => String(s.value ?? ""));
  return (
    <FormField choice field={field} label={t`Kind`} required>
      {(control) => (
        <SelectControl
          {...control}
          value={value}
          options={knowledgeKindOptions.map((k) => ({
            value: k,
            label: `${i18n._(knowledgeKindLabels[k])} – ${i18n._(knowledgeKindDescriptions[k])}`,
          }))}
          onValueChange={(next) => field.handleChange(next ?? "")}
          onBlur={field.handleBlur}
        />
      )}
    </FormField>
  );
}

export function TitleField({ field }: { field: AnyFieldApi }) {
  const { t } = useLingui();
  const value = useStore(field.store, (s) => String(s.value ?? ""));
  return (
    <FormField field={field} label={t`Title`} required>
      {(control) => (
        <Input
          {...control}
          autoComplete="off"
          maxLength={TITLE_MAX}
          value={value}
          onChange={(e) => field.handleChange(e.target.value)}
          onBlur={field.handleBlur}
        />
      )}
    </FormField>
  );
}

/**
 * Divisions and teams to share with, in one chips picker (≤ 50). Suggestions come from
 * GET /share-targets (the whole organization, server search); existing shares keep the names the
 * API returned (`known`). The owning division is left out (it can always read; the API rejects it).
 */
export function SharesField({
  field,
  owningDivisionId,
  known = [],
}: {
  field: AnyFieldApi;
  owningDivisionId: string;
  known?: readonly KnowledgeShare[];
}) {
  const { t } = useLingui();
  const value = useStore(field.store, (s) => s.value as KnowledgeShareInput[]);
  const count = value.length;
  return (
    <FormField
      field={field}
      label={t`Share with`}
      description={t`${count} of ${SHARES_MAX} selected`}
    >
      {(control) => (
        <ShareTargetPicker
          control={control}
          value={value}
          onValueChange={(next) => field.handleChange(next)}
          onBlur={field.handleBlur}
          owningDivisionId={owningDivisionId}
          known={known}
        />
      )}
    </FormField>
  );
}
