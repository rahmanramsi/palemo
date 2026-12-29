import { useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";

import type { Division } from "@/api/generated/model/division";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast-manager";
import { useUpdateDivision } from "@/features/org/mutations";
import { fetchLatestDivision } from "@/features/org/queries";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormField } from "@/shared/forms/form-field";
import { RequiredNote } from "@/shared/forms/required";
import { SubmitButton } from "@/shared/forms/submit-button";
import { apiFormOptions, useApiFormErrors } from "@/shared/forms/use-api-form-errors";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";
import { useOpening } from "@/shared/overlays/use-opening";

export const TASK_PREFIX_MAX = 10;

export const prefixFormSchema = z.object({
  task_prefix: z
    .string()
    .min(1)
    .max(TASK_PREFIX_MAX)
    .regex(/^[A-Z0-9]+$/),
});

export function normalizePrefixInput(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, TASK_PREFIX_MAX);
}

type Close = (options?: { force?: boolean }) => void;

export default function DivisionPrefixDialog({
  open,
  onClose,
  division,
}: {
  open: boolean;
  onClose: Close;
  division: Division;
}) {
  const { t } = useLingui();
  const { dirty, setDirty, opening } = useOpening(open);
  return (
    <ResponsiveDialog
      open={open}
      onClose={onClose}
      title={t`Change task number prefix`}
      dirty={dirty}
    >
      <PrefixForm key={opening} division={division} onClose={onClose} onDirty={setDirty} />
    </ResponsiveDialog>
  );
}

function PrefixForm({
  division,
  onClose,
  onDirty,
}: {
  division: Division;
  onClose: Close;
  onDirty: (dirty: boolean) => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const errors = useApiFormErrors();
  const update = useUpdateDivision();
  const [versionSeenAtOpen, setVersionSeenAtOpen] = useState(() => ({
    id: division.id,
    version: division.version,
  }));
  const form = useForm({
    ...apiFormOptions,
    defaultValues: { task_prefix: division.task_prefix },
    validators: { onChange: prefixFormSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      try {
        if (value.task_prefix !== division.task_prefix) {
          await update(versionSeenAtOpen, { task_prefix: value.task_prefix });
          toast.add({ type: "success", title: t`Division saved` });
        }
        onClose({ force: true });
      } catch (e) {
        errors.handleError(form, e);
      }
    },
    listeners: {
      ...apiFormOptions.listeners,
      onChange: (props) => {
        apiFormOptions.listeners.onChange(props);
        onDirty(props.formApi.state.isDirty);
      },
    },
  });

  return (
    <ApiForm form={form} formRef={errors.formRef} className="contents">
      <OverlayBody>
        <RequiredNote />
        <FormErrorAlert
          error={errors.error}
          unmappedFieldErrors={errors.unmappedFieldErrors}
          onLoadLatest={() => {
            errors.clear();
            void fetchLatestDivision(queryClient, division.id).then(
              (latest) => setVersionSeenAtOpen({ id: latest.id, version: latest.version }),
              () => undefined,
            );
          }}
        />
        <form.Field name="task_prefix">
          {(field) => (
            <FormField field={field} label={t`Prefix`} required>
              {(control) => (
                <Input
                  {...control}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={TASK_PREFIX_MAX}
                  className="font-numeric uppercase"
                  value={field.state.value}
                  onChange={(e) => field.handleChange(normalizePrefixInput(e.target.value))}
                  onBlur={field.handleBlur}
                />
              )}
            </FormField>
          )}
        </form.Field>
      </OverlayBody>
      <OverlayFooter>
        <Button type="button" variant="outline" onClick={() => onClose()}>
          {t`Cancel`}
        </Button>
        <SubmitButton form={form} pendingLabel={t`Saving…`}>
          {t`Change task number prefix`}
        </SubmitButton>
      </OverlayFooter>
    </ApiForm>
  );
}
