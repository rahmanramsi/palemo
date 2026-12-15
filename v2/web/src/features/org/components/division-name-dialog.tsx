import { useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type { Division } from "@/api/generated/model/division";
import type { DivisionUpdate } from "@/api/generated/model/divisionUpdate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast-manager";
import { useUpdateDivision } from "@/features/org/mutations";
import { fetchLatestDivision } from "@/features/org/queries";
import { NAME_MAX, nameFormSchema } from "@/features/org/schemas";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { RequiredNote } from "@/shared/forms/required";
import { FormField } from "@/shared/forms/form-field";
import { SubmitButton } from "@/shared/forms/submit-button";
import { apiFormOptions, useApiFormErrors } from "@/shared/forms/use-api-form-errors";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";
import { useOpening } from "@/shared/overlays/use-opening";

type Close = (options?: { force?: boolean }) => void;

export default function DivisionNameDialog({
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
    <ResponsiveDialog open={open} onClose={onClose} title={t`Rename division`} dirty={dirty}>
      <NameForm key={opening} division={division} onClose={onClose} onDirty={setDirty} />
    </ResponsiveDialog>
  );
}

function NameForm({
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
    defaultValues: { name: division.name },
    validators: { onChange: nameFormSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      const name = value.name.trim();
      try {
        if (name !== division.name) {
          await update(versionSeenAtOpen, { name } as DivisionUpdate);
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
        <form.Field name="name">
          {(field) => (
            <FormField field={field} label={t`Division name`} required>
              {(control) => (
                <Input
                  {...control}
                  autoComplete="off"
                  maxLength={NAME_MAX}
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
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
          {t`Rename division`}
        </SubmitButton>
      </OverlayFooter>
    </ApiForm>
  );
}
