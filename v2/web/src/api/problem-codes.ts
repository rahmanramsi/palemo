// Messages by problem `code` (RFC 9457 `code`), split from problem-messages.ts into a lazy chunk so
// the main chunk stays small. Loaded on idle after start and on the first error
// (loadProblemMessages); until then problemMessage() falls back to the generic text per status.
// Same rules as problem-messages.ts: the ONE place where codes become user-facing text.
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import { CLIENT_ERROR_CODES } from "@/api/errors";

/** Messages by problem `code` (status-independent; codes are unique across statuses). */
export const byCode: Record<string, MessageDescriptor> = {
  // 400
  invalid_cursor: msg`This list changed since you opened it. Showing the first page again.`,
  invalid_parameter: msg`The request had an invalid value. Reload the page and try again.`,
  malformed_json: msg`The request could not be read. Reload the page and try again.`,
  // 401
  unauthenticated: msg`Your session has ended. Sign in again to continue.`,
  // 403
  forbidden: msg`You don’t have permission to do this.`,
  cross_origin_request: msg`This request was blocked for your security. Reload the page and try again.`,
  self_review_forbidden: msg`You can’t review your own task.`,
  not_a_reviewer: msg`You aren’t a reviewer for this task.`,
  timer_not_assignee: msg`Only the person assigned to this task can track time on it.`,
  objective_year_closed: msg`This year is closed. Its objectives and KPIs can only be changed by an admin.`,
  platform_admin_required: msg`Only platform administrators can open this page.`,
  workspace_not_ready: msg`Your organization hasn’t been set up in Palemo yet. Contact the Ecopa organization owner.`,
  account_disabled: msg`Your account is disabled. Contact an admin.`,
  app_access_revoked: msg`Access to Palemo was removed in Ecopa. Contact the Ecopa organization owner.`,
  // 404
  not_found: msg`This item doesn’t exist, or you don’t have access to it.`,
  // 409
  conflict: msg`This change conflicts with the current data. Reload and try again.`,
  idempotency_in_progress: msg`Your previous request is still being processed. Wait a moment and try again.`,
  lock_timeout: msg`Someone else is changing this right now. Try again in a moment.`,
  invalid_status_transition: msg`This item can’t move to that status from its current status.`,
  email_taken: msg`A user with this email already exists.`,
  review_already_decided: msg`This review has already been decided.`,
  kpi_has_tasks: msg`This KPI still has tasks. Move or delete them first.`,
  project_has_tasks: msg`This project still has tasks. Move or delete them first.`,
  objective_has_kpis: msg`This objective still has KPIs. Move or delete them first.`,
  task_in_review: msg`This task is in review and can’t be changed now.`,
  project_closed: msg`This project is completed or cancelled and can’t be changed.`,
  task_closed: msg`This task is done or rejected and can’t be changed.`,
  timer_already_running: msg`A timer is already running. Stop it before starting another one.`,
  timer_not_running: msg`No timer is running. It may have been stopped in another tab or device.`,
  project_has_pending_reviews: msg`This project still has tasks waiting for review. Decide them first.`,
  // Completing a project while a task is still open (not yet in the contract text; see report-fix).
  project_has_open_tasks: msg`This project still has open tasks. Finish, reject or delete them before completing it.`,
  workspace_already_linked: msg`Your organization is already set up in Palemo. Sign in with Ecopa again.`,
  reconcile_unavailable: msg`Sync isn’t available. Turn on the integration, finish registration and add an API token first.`,
  ecopa_sub_taken: msg`This Ecopa account is already linked to another user.`,
  // Division archive (contract-changes 2026-12-14): the API's `detail`, translated (its English
  // text never reaches users; the named variant reads the same without the name).
  division_archived: msg`This division is archived. Restore it to make changes.`,
  division_not_archived: msg`This division is already active.`,
  // 412 / 428
  version_mismatch: msg`Someone else changed this since you opened it. Load the latest version to continue; your input is kept.`,
  precondition_required: msg`The app sent an incomplete request. Reload the page and try again.`,
  // 413 / 415
  payload_too_large: msg`This is too large to save. Shorten it and try again.`,
  unsupported_media_type: msg`The app sent a request in an unsupported format. Reload the page and try again.`,
  // 422
  validation_failed: msg`Some fields need to be fixed.`,
  idempotency_key_reused: msg`The form changed while it was being sent. Submit it again.`,
  kpi_weights_not_100: msg`KPI weights must add up to 100%.`,
  kpi_weights_incomplete: msg`Every KPI of this objective needs a weight.`,
  kpi_limit_reached: msg`This objective already has the maximum number of KPIs.`,
  kpi_target_equals_baseline: msg`Enter a target different from the starting value`,
  kpi_actual_read_only: msg`This KPI’s actual is counted from tasks and can’t be edited.`,
  // KPI check-ins and rules (package 5; contract-web.md §E). Wording may be tuned by the i18n
  // integrator only; areas never add codes here themselves (owner D).
  kpi_sum_baseline_not_zero: msg`A KPI counted as a total starts at 0. Clear the starting value or enter 0.`,
  kpi_has_checkins: msg`This KPI already has check-ins, so its frequency and year can’t change.`,
  kpi_not_checkin_source: msg`This KPI’s actual doesn’t come from check-ins.`,
  invalid_period: msg`Choose a period of this KPI’s year.`,
  // Knowledge documents and links (packages 3–4).
  document_invalid: msg`This file isn’t a readable Word document.`,
  document_unsafe: msg`This document can’t be saved because it contains unsupported content.`,
  knowledge_link_limit: msg`This item already has 10 linked knowledge items. Unlink one first.`,
  // Excel import (package 5).
  import_file_invalid: msg`This file can’t be read. Upload an .xlsx file.`,
  import_has_errors: msg`Fix the rows with errors in the file, then upload it again.`,
  checklist_limit_reached: msg`This task already has the maximum number of checklist items.`,
  date_range_invalid: msg`Enter an end date on or after the start date`,
  task_parent_conflict: msg`A task can belong to a KPI or a project, not both.`,
  task_unassigned: msg`Assign this task to someone first.`,
  assignee_not_in_division: msg`The assignee must be a member of this division.`,
  pic_not_in_division: msg`The person in charge must be a member of this division.`,
  parent_division_mismatch: msg`This item must belong to the same division as its parent.`,
  supervisor_role_required: msg`Only users with the Supervisor role can supervise a division.`,
  no_eligible_reviewer: msg`No one can review this task yet. Ask your supervisor to assign a reviewer.`,
  review_notes_required: msg`Add a note explaining what needs to change.`,
  cannot_modify_self: msg`You can’t change your own role or status.`,
  last_admin: msg`The organization needs at least one active admin. Make someone else an admin first.`,
  // 429
  rate_limited: msg`Too many requests. Wait a moment and try again.`,
  // 500
  internal_error: msg`Unexpected error. Try again.`,
  // 503 (Timeout response)
  timeout: msg`No response in time. Try again.`,
  query_timeout: msg`No response in time. Try again.`,
  transaction_timeout: msg`No response in time. Try again.`,
  service_unavailable: msg`Not available right now. Try again.`,
  // Probe-only codes (GET /readyz); listed so they never fall through to English text.
  database_unavailable: msg`Not available right now. Try again.`,
  shutting_down: msg`Not available right now. Try again in a moment.`,
  // Any path: 405 (wrong method) and 501 (pre-release: operation not built yet on this server).
  method_not_allowed: msg`The app sent an unsupported request. Reload the page and try again.`,
  not_implemented: msg`This feature isn’t available on the server yet.`,
  // Client-side codes (src/api/client.ts)
  [CLIENT_ERROR_CODES.network]: msg`Can’t reach the server. Check your connection and try again.`,
  [CLIENT_ERROR_CODES.unexpectedResponse]: msg`The server sent an unexpected response. Try again.`,
};
