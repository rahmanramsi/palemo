// Review status and reviewer scope labels (UX §7.6: badges are icon + text). The scope order and
// fallthrough follow the contract's ReviewerScope (PLAN §2b): assigned reviewers → division
// supervisors → managers → admins.
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import {
  CheckIcon,
  EyeIcon,
  RotateCcwIcon,
  UserCheckIcon,
  UsersIcon,
  XIcon,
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
};

export const reviewTones: Record<ReviewStatus, StatusTone> = {
  pending: "info",
  approved: "on_track",
  revision_requested: "at_risk",
  rejected: "danger",
};

export const reviewIcons: Record<ReviewStatus, LucideIcon> = {
  pending: EyeIcon,
  approved: CheckIcon,
  revision_requested: RotateCcwIcon,
  rejected: XIcon,
};

/** Short badge text for the queue column. */
export const scopeLabels: Record<ReviewerScope, MessageDescriptor> = {
  assigned_reviewers: msg`Assigned reviewers`,
  division_supervisors: msg`Division supervisors`,
  managers: msg`All managers`,
  admins: msg`Admins`,
};

export const scopeIcons: Record<ReviewerScope, LucideIcon> = {
  assigned_reviewers: UserCheckIcon,
  division_supervisors: UsersIcon,
  managers: UsersIcon,
  admins: UsersIcon,
};

/** True for shared queues where several people can decide and the first decision wins. */
export function isSharedScope(scope: ReviewerScope): boolean {
  return scope !== "assigned_reviewers";
}

/** Decision buttons: the same words as the confirmation that follows (W-30, F-r6-052). */
export const decisionLabels: Record<ReviewDecision, MessageDescriptor> = {
  approve: msg`Approve task`,
  request_revision: msg`Request revision`,
  reject: msg`Reject task`,
};
