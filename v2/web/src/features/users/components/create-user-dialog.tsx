// Lazy chunk: "Add user" (UX §8.2, `?new=user`). POST /users with an Idempotency-Key.
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";

import type { Role } from "@/api/generated/model/role";
import type { UserCreate } from "@/api/generated/model/userCreate";
import { CreateUserBody } from "@/api/generated/zod/users/users.zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/components/ui/toast-manager";
import { roleDescriptions, roleLabels, roleOptions } from "@/features/users/labels";
import { DivisionIdsField, TeamIdsField } from "@/features/users/components/user-membership-fields";
import { useCreateUser } from "@/features/users/mutations";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormField } from "@/shared/forms/form-field";
import { RequiredNote } from "@/shared/forms/required";
import { SubmitButton } from "@/shared/forms/submit-button";
import { apiFormOptions, useApiFormErrors } from "@/shared/forms/use-api-form-errors";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";

// `locale` is left to the server default (en); the user picks their language after signing in.
// The id lists are always arrays in the form and omitted from the request when empty.
const createUserSchema = CreateUserBody.omit({ locale: true }).required({
  division_ids: true,
  team_ids: true,
});
type CreateUserValues = Required<Omit<UserCreate, "locale">>;
const defaultValues: CreateUserValues = {
  name: "",
  email: "",
  role: "staff",
  division_ids: [],
  team_ids: [],
};

export default function CreateUserDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: (options?: { force?: boolean }) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const errors = useApiFormErrors();
  const createUser = useCreateUser();

  const form = useForm({
    ...apiFormOptions,
    defaultValues,
    validators: { onChange: createUserSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      const payload: UserCreate = {
        name: value.name.trim(),
        email: value.email.trim(),
        role: value.role,
        // Contract: division_ids only with role supervisor (otherwise 422 not_allowed).
        ...(value.role === "supervisor" && value.division_ids.length > 0
          ? { division_ids: value.division_ids }
          : {}),
        ...(value.team_ids.length > 0 ? { team_ids: value.team_ids } : {}),
      };
      try {
        const user = await createUser.submit(payload);
        const name = user.name;
        toast.add({ type: "success", title: t`${name} added` });
        form.reset();
        onClose({ force: true });
      } catch (e) {
        errors.handleError(form, e);
      }
    },
  });
  const dirty = useStore(form.store, (s) => s.isDirty);
  const roleItems = roleOptions.map((value) => ({ value, label: i18n._(roleLabels[value]) }));

  return (
    <ResponsiveDialog open={open} onClose={onClose} title={t`Add user`} dirty={dirty}>
      <ApiForm form={form} formRef={errors.formRef} className="contents">
        <OverlayBody>
          <RequiredNote />
          <FormErrorAlert error={errors.error} unmappedFieldErrors={errors.unmappedFieldErrors} />
          <form.Field name="name">
            {(field) => (
              <FormField field={field} label={t`Full name`} required>
                {(control) => (
                  <Input
                    {...control}
                    autoComplete="name"
                    maxLength={200}
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    onBlur={field.handleBlur}
                  />
                )}
              </FormField>
            )}
          </form.Field>
          <form.Field name="email">
            {(field) => (
              <FormField field={field} label={t`Work email`} required>
                {(control) => (
                  <Input
                    {...control}
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={254}
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    onBlur={field.handleBlur}
                  />
                )}
              </FormField>
            )}
          </form.Field>
          <form.Field
            name="role"
            listeners={{
              // Supervised divisions only apply to supervisors: clear them on any other role.
              onChange: ({ value }) => {
                if (value !== "supervisor" && form.getFieldValue("division_ids").length > 0) {
                  form.setFieldValue("division_ids", []);
                }
              },
            }}
          >
            {(field) => (
              <FormField
                choice
                field={field}
                label={t`Role`}
                required
                description={i18n._(roleDescriptions[field.state.value])}
              >
                {({ name, required, ...control }) => (
                  <Select
                    name={name}
                    required={required ?? false}
                    value={field.state.value}
                    items={roleItems}
                    onValueChange={(value) => {
                      if (value) field.handleChange(value as Role);
                    }}
                  >
                    <SelectTrigger {...control} className="w-full" onBlur={field.handleBlur}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {roleItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>
            )}
          </form.Field>
          <form.Subscribe selector={(state) => state.values.role}>
            {(role) =>
              role === "supervisor" ? (
                <form.Field name="division_ids">
                  {(field) => <DivisionIdsField field={field} />}
                </form.Field>
              ) : null
            }
          </form.Subscribe>
          <form.Field name="team_ids">{(field) => <TeamIdsField field={field} />}</form.Field>
        </OverlayBody>
        <OverlayFooter>
          <Button type="button" variant="outline" onClick={() => onClose()}>
            {t`Cancel`}
          </Button>
          <SubmitButton form={form} pendingLabel={t`Adding…`}>
            {t`Add user`}
          </SubmitButton>
        </OverlayFooter>
      </ApiForm>
    </ResponsiveDialog>
  );
}
