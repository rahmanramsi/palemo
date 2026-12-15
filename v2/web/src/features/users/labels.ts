import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";

import type { Role } from "@/api/generated/model/role";
import type { UserStatus } from "@/api/generated/model/userStatus";

export { roleLabels } from "@/app/navigation";

export const roleOptions = [
  "staff",
  "supervisor",
  "manager",
  "admin",
] as const satisfies readonly Role[];
export const statusOptions = ["active", "disabled"] as const satisfies readonly UserStatus[];

export const statusLabels: Record<UserStatus, MessageDescriptor> = {
  active: msg`Active`,
  disabled: msg`Deactivated`,
};

export const roleDescriptions: Record<Role, MessageDescriptor> = {
  staff: msg`Assigned tasks, time tracking and knowledge`,
  supervisor: msg`Objectives, KPIs, projects, reviews and workload of supervised divisions`,
  manager: msg`Objectives, KPIs, projects and reviews in every division`,
  admin: msg`Everything in every division, plus organization, users and audit log`,
};

export { initialsOf } from "@/shared/lib/initials";
