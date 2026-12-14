// Lazy chunk (through user-action-dialog): "Edit name" for one user (J-A2). PATCH /users/{id} with
// `name` and If-Match. The email is not editable: UserUpdate has no `email` (api-gaps.md
// F-after-014).
import { useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";

import type { User } from "@/api/generated/model/user";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast-manager";
import { usePatchUser } from "@/features/users/mutations";
import { fetchLatestUser } from "@/features/users/queries";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { RequiredNote } from "@/shared/forms/required";
import { FormField } from "@/shared/forms/form-field";
import { SubmitButton } from "@/shared/forms/submit-button";
import {
  apiFormOptions,
  useApiFormErrors,
  useUnsavedChanges,
} from "@/shared/forms/use-api-form-errors";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";

/** Contract: UserUpdate.name 1–200. */
const NAME_MAX = 200;
const schema = z.object({ name: z.string().trim().min(1).max(NAME_MAX) });

export function EditUserNameDialog({
  user: initial,
  open,
  onOpenChange,
}: {
  user: User;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const errors = useApiFormErrors();
  const update = usePatchUser();
  // The record whose version is sent; "Load latest version" after a 412 replaces it.
  const [user, setUser] = useState(initial);
  const form = useForm({
    ...apiFormOptions,
    defaultValues: { name: initial.name },
    validators: { onChange: schema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      const name = value.name.trim();
      try {
        if (name !== user.name) await update.patch(user, { name });
        toast.add({ type: "success", title: t`Name saved` });
        onOpenChange(false);
      } catch (e) {
        errors.handleError(form, e);
      }
    },
  });
  const dirty = useUnsavedChanges(form, errors);
  const close = () => onOpenChange(false);
  // Names the user like its sibling dialogs ("Change {name}’s role", F-r4-040).
  const currentName = initial.name;
  return (
    <ResponsiveDialog
      open={open}
      onClose={close}
      title={t`Edit ${currentName}’s name`}
      dirty={dirty}
    >
      <ApiForm form={form} formRef={errors.formRef} className="contents">
        <OverlayBody>
          <RequiredNote />
          <FormErrorAlert
            error={errors.error}
            unmappedFieldErrors={errors.unmappedFieldErrors}
            onLoadLatest={() => {
              errors.clear();
              // Keep the typed name; the latest record supplies the version for the next save.
              void fetchLatestUser(queryClient, user.id).then(setUser, () => undefined);
            }}
          />
          <form.Field name="name">
            {(field) => (
              <FormField field={field} label={t`Full name`} required>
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
          <Button type="button" variant="outline" onClick={close}>
            {t`Cancel`}
          </Button>
          <SubmitButton form={form} pendingLabel={t`Saving…`}>
            {t`Save name`}
          </SubmitButton>
        </OverlayFooter>
      </ApiForm>
    </ResponsiveDialog>
  );
}
