// Lazy chunk: "Create team" (`?new=team`). POST /teams {division_id, name} with an Idempotency-Key.
import { useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast-manager";
import { useCreateTeam } from "@/features/org/mutations";
import { NAME_MAX, nameFormSchema } from "@/features/org/schemas";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormField } from "@/shared/forms/form-field";
import { RequiredNote } from "@/shared/forms/required";
import { SubmitButton } from "@/shared/forms/submit-button";
import { apiFormOptions, useApiFormErrors } from "@/shared/forms/use-api-form-errors";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";

export default function CreateTeamDialog({
  open,
  onClose,
  divisionId,
}: {
  open: boolean;
  onClose: (options?: { force?: boolean }) => void;
  divisionId: string;
}) {
  const { t } = useLingui();
  const errors = useApiFormErrors();
  const createTeam = useCreateTeam();

  const form = useForm({
    ...apiFormOptions,
    defaultValues: { name: "" },
    validators: { onChange: nameFormSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      try {
        const team = await createTeam({ division_id: divisionId, name: value.name.trim() });
        const name = team.name;
        toast.add({ type: "success", title: t`Team ${name} added` });
        form.reset();
        onClose({ force: true });
      } catch (e) {
        errors.handleError(form, e);
      }
    },
  });
  const dirty = useStore(form.store, (s) => s.isDirty);

  return (
    <ResponsiveDialog open={open} onClose={onClose} title={t`Create team`} dirty={dirty}>
      <ApiForm form={form} formRef={errors.formRef} className="contents">
        <OverlayBody>
          <RequiredNote />
          <FormErrorAlert error={errors.error} unmappedFieldErrors={errors.unmappedFieldErrors} />
          <form.Field name="name">
            {(field) => (
              <FormField field={field} label={t`Team name`} required>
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
          <SubmitButton form={form} pendingLabel={t`Creating…`}>
            {t`Create team`}
          </SubmitButton>
        </OverlayFooter>
      </ApiForm>
    </ResponsiveDialog>
  );
}
