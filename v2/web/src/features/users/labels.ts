import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";

import type { TenantRole } from "@/api/generated/model/tenantRole";
import type { UserStatus } from "@/api/generated/model/userStatus";

export { roleLabels } from "@/app/shell/shell-model";

export const tenantRoleChoices = ["none", "manager", "admin"] as const;
export type TenantRoleChoice = (typeof tenantRoleChoices)[number];

export const tenantRoleChoiceLabels: Record<TenantRoleChoice, MessageDescriptor> = {
  none: msg`None`,
  manager: msg`Manager`,
  admin: msg`Admin`,
};

export function tenantRoleOf(choice: TenantRoleChoice): TenantRole | null {
  return choice === "none" ? null : choice;
}

export function choiceOf(role: TenantRole | null | undefined): TenantRoleChoice {
  return role ?? "none";
}
export const statusOptions = ["active", "disabled"] as const satisfies readonly UserStatus[];

export const statusLabels: Record<UserStatus, MessageDescriptor> = {
  active: msg`Active`,
  disabled: msg`Deactivated`,
};

export const roleDescriptions: Record<TenantRole, MessageDescriptor> = {
  manager: msg`Objectives, KPIs, projects and reviews in every division`,
  admin: msg`Everything in every division, plus organization, users and audit log`,
};
