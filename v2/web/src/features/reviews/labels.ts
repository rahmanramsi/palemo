import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import {
  CheckIcon,
  EyeIcon,
  RotateCcwIcon,
  UserCheckIcon,
  UsersIcon,
  XIcon,
  Undo2Icon,
  type LucideIcon,
} from "lucide-react";

import type { ReviewDecision } from "@/api/generated/model/reviewDecision";
import type { ReviewerScope } from "@/api/generated/model/reviewerScope";
import type { ReviewStatus } from "@/api/generated/model/reviewStatus";
import type { StatusTone } from "@/shared/display/status-badge";

export const reviewLabels: Record<ReviewStatus, MessageDescriptor> = {
  pending: msg`In review`,
  approved: msg`Approved`,
  revision_requested: msg`Revision requested`,
  rejected: msg`Rejected`,
  withdrawn: msg`Withdrawn`,
};

export const reviewTones: Record<ReviewStatus, StatusTone> = {
  pending: "info",
  approved: "on_track",
  revision_requested: "at_risk",
  rejected: "danger",
  withdrawn: "neutral",
};

export const reviewIcons: Record<ReviewStatus, LucideIcon> = {
  pending: EyeIcon,
  approved: CheckIcon,
  revision_requested: RotateCcwIcon,
  rejected: XIcon,
  withdrawn: Undo2Icon,
};

export const scopeLabels: Record<ReviewerScope, MessageDescriptor> = {
  assigned_reviewers: msg`Assigned reviewers`,
  supervisors: msg`Division supervisors`,
  managers: msg`All managers`,
  admins: msg`Admins`,
};

export const scopeIcons: Record<ReviewerScope, LucideIcon> = {
  assigned_reviewers: UserCheckIcon,
  supervisors: UsersIcon,
  managers: UsersIcon,
  admins: UsersIcon,
};

export function isSharedScope(scope: ReviewerScope): boolean {
  return scope !== "assigned_reviewers";
}

export const decisionLabels: Record<ReviewDecision, MessageDescriptor> = {
  approve: msg`Approve task`,
  request_revision: msg`Request revision`,
  reject: msg`Reject task`,
};

export function isEscalatedScope(scope: ReviewerScope): boolean {
  return scope === "managers" || scope === "admins";
}
