// Lazy chunk: "Create division" (`?new=division`, UX §8.2). POST /divisions with an Idempotency-Key.
// Vision and mission are long text, so they are filled in on the edit route afterwards.
import { useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast-manager";
import { useCreateDivision } from "@/features/org/mutations";
import { NAME_MAX, nameFormSchema } from "@/features/org/schemas";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormField } from "@/shared/forms/form-field";
import { RequiredNote } from "@/shared/forms/required";
import { SubmitButton } from "@/shared/forms/submit-button";
import { apiFormOptions, useApiFormErrors } from "@/shared/forms/use-api-form-errors";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";

export default function CreateDivisionDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: (options?: { force?: boolean }) => void;
}) {
  const { t } = useLingui();
  const errors = useApiFormErrors();
  const createDivision = useCreateDivision();

  const form = useForm({
    ...apiFormOptions,
    defaultValues: { name: "" },
    validators: { onChange: nameFormSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      try {
        const division = await createDivision({ name: value.name.trim() });
        const name = division.name;
        toast.add({ type: "success", title: t`Division ${name} added` });
        form.reset();
        onClose({ force: true });
      } catch (e) {
        errors.handleError(form, e);
      }
    },
  });
  const dirty = useStore(form.store, (s) => s.isDirty);

  return (
    <ResponsiveDialog open={open} onClose={onClose} title={t`Create division`} dirty={dirty}>
      <ApiForm form={form} formRef={errors.formRef} className="contents">
        <OverlayBody>
          <RequiredNote />
          <FormErrorAlert error={errors.error} unmappedFieldErrors={errors.unmappedFieldErrors} />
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
          <SubmitButton form={form} pendingLabel={t`Creating…`}>
            {t`Create division`}
          </SubmitButton>
        </OverlayFooter>
      </ApiForm>
    </ResponsiveDialog>
  );
}
