import { describe, expect, test } from "bun:test";

import {
  expectsAttachmentUpload,
  TASK_ATTACHMENTS_MAX,
  type AttachmentSpaceTask,
} from "../src/features/tasks/attachments/attachment-space";

const me = "00000000-0000-4000-8000-000000000001";
const denied = { can_label: false };

function task(
  over: Partial<Omit<AttachmentSpaceTask, "permissions">> & {
    permissions?: Partial<NonNullable<AttachmentSpaceTask["permissions"]>>;
  } = {},
): AttachmentSpaceTask {
  return {
    status: "todo",
    attachment_count: 0,
    reviewer_source: null,
    reviewers: [],
    ...over,
    permissions: { ...denied, ...over.permissions },
  } as AttachmentSpaceTask;
}

const reviewer = [{ id: me, name: "Reviewer" }] as AttachmentSpaceTask["reviewers"];

describe("space for the attachment upload action", () => {
  test("is reserved for everyone who may label the task", () => {
    expect(expectsAttachmentUpload(task({ permissions: { can_label: true } }), me)).toBe(true);
  });

  test("is reserved for a reviewer named on the task, not for a default reviewer", () => {
    expect(
      expectsAttachmentUpload(task({ reviewer_source: "task", reviewers: reviewer }), me),
    ).toBe(true);
    expect(
      expectsAttachmentUpload(task({ reviewer_source: "project", reviewers: reviewer }), me),
    ).toBe(false);
  });

  test("is not reserved for a viewer, a closed task or a full task", () => {
    const permissions = { can_label: true };
    expect(expectsAttachmentUpload(task(), me)).toBe(false);
    expect(expectsAttachmentUpload(task({ permissions, status: "done" }), me)).toBe(false);
    expect(expectsAttachmentUpload(task({ permissions, status: "rejected" }), me)).toBe(false);
    expect(
      expectsAttachmentUpload(task({ permissions, attachment_count: TASK_ATTACHMENTS_MAX }), me),
    ).toBe(false);
  });
});
