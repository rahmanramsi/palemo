import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";
import { z } from "zod";

import type { DivisionMembership } from "@/api/generated/model/divisionMembership";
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
import {
  roleDescriptions,
  tenantRoleChoiceLabels,
  tenantRoleChoices,
  tenantRoleOf,
  type TenantRoleChoice,
} from "@/features/users/labels";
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

const MEMBERSHIPS_MAX = 50;

const createUserSchema = CreateUserBody.pick({ name: true, email: true }).extend({
  tenant_role: z.enum(tenantRoleChoices),
  supervisor_division_ids: z.array(z.uuid()).max(MEMBERSHIPS_MAX),
  staff_division_ids: z.array(z.uuid()).max(MEMBERSHIPS_MAX),
  team_ids: z.array(z.uuid()).max(MEMBERSHIPS_MAX),
});
type CreateUserValues = {
  name: string;
  email: string;
  tenant_role: TenantRoleChoice;
  supervisor_division_ids: string[];
  staff_division_ids: string[];
  team_ids: string[];
};
const defaultValues: CreateUserValues = {
  name: "",
  email: "",
  tenant_role: "none",
  supervisor_division_ids: [],
  staff_division_ids: [],
  team_ids: [],
};

function membershipsOf(values: CreateUserValues): DivisionMembership[] {
  const supervised = new Set(values.supervisor_division_ids);
  return [
    ...values.supervisor_division_ids.map((id) => ({
      division_id: id,
      role: "supervisor" as const,
    })),
    ...values.staff_division_ids
      .filter((id) => !supervised.has(id))
      .map((id) => ({ division_id: id, role: "staff" as const })),
  ];
}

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
      const memberships = membershipsOf(value);
      const tenantRole = tenantRoleOf(value.tenant_role);
      const payload: UserCreate = {
        name: value.name.trim(),
        email: value.email.trim(),
        ...(tenantRole ? { tenant_role: tenantRole } : {}),
        ...(memberships.length > 0 ? { memberships } : {}),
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
  const roleItems = tenantRoleChoices.map((value) => ({
    value,
    label: i18n._(tenantRoleChoiceLabels[value]),
  }));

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
          <form.Field name="tenant_role">
            {(field) => (
              <FormField
                choice
                field={field}
                label={t`Organization role`}
                required
                description={
                  field.state.value === "none"
                    ? undefined
                    : i18n._(roleDescriptions[field.state.value])
                }
              >
                {({ name, required, ...control }) => (
                  <Select
                    name={name}
                    required={required ?? false}
                    value={field.state.value}
                    items={roleItems}
                    onValueChange={(value) => {
                      if (value) field.handleChange(value as TenantRoleChoice);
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
          <form.Field name="supervisor_division_ids">
            {(field) => <DivisionIdsField field={field} label={t`Supervisor in`} />}
          </form.Field>
          <form.Field name="staff_division_ids">
            {(field) => <DivisionIdsField field={field} label={t`Staff in`} />}
          </form.Field>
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
