import { describe, expect, test } from "bun:test";

import type { ProjectStatus } from "@/api/generated/model/projectStatus";
import type { TaskAssignee } from "@/api/generated/model/taskAssignee";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { TaskPermissions } from "@/api/generated/model/taskPermissions";
import type { TaskStatus } from "@/api/generated/model/taskStatus";
import type { UserSummary } from "@/api/generated/model/userSummary";
import {
  canToggleReviewRequired,
  fieldSaving,
  ownReviewers,
  partOfAccess,
  partOfChanges,
  picsWithSupporting,
  resolveTextConflict,
  saveText,
  taskFieldAccess,
} from "@/features/tasks/edit-model";

const person = (id: string, is_primary = false) =>
  ({ id, name: id, is_primary }) as TaskAssignee & UserSummary;

const permissions = (over: Partial<TaskPermissions> = {}) =>
  ({
    can_edit: true,
    can_set_reviewers: true,
    can_change_review_required: true,
    ...over,
  }) as TaskPermissions;

const task = (
  status: TaskStatus,
  over: Partial<TaskPermissions> = {},
  project_status: ProjectStatus | null = null,
) => ({ status, permissions: permissions(over), context: { project_status } });

describe("taskFieldAccess", () => {
  test("an open task is editable without a lock", () => {
    expect(taskFieldAccess(task("todo"))).toEqual({
      fields: true,
      reviewers: true,
      fieldsLock: null,
      reviewersLock: null,
    });
  });

  test("in review only the reviewer stays editable", () => {
    expect(taskFieldAccess(task("review", { can_edit: false }))).toEqual({
      fields: false,
      reviewers: true,
      fieldsLock: "review",
      reviewersLock: null,
    });
  });

  test("done and rejected lock everything with their own reason", () => {
    for (const status of ["done", "rejected"] as const) {
      expect(taskFieldAccess(task(status))).toEqual({
        fields: false,
        reviewers: false,
        fieldsLock: status,
        reviewersLock: status,
      });
    }
  });

  test("a closed project locks everything, also while in review", () => {
    for (const project of ["completed", "cancelled"] as const) {
      const access = taskFieldAccess(task("review", {}, project));
      expect(access.fieldsLock).toBe("project_closed");
      expect(access.reviewersLock).toBe("project_closed");
      expect(access.reviewers).toBe(false);
    }
  });

  test("missing permission is plain text without a reason", () => {
    expect(taskFieldAccess(task("todo", { can_edit: false, can_set_reviewers: false }))).toEqual({
      fields: false,
      reviewers: false,
      fieldsLock: null,
      reviewersLock: null,
    });
  });
});

describe("partOfAccess", () => {
  const partOf = (
    over: Partial<TaskPermissions> = {},
    parent_task_id: string | null = null,
    status: TaskStatus = "todo",
  ) => partOfAccess({ ...task(status, { can_change_context: true, ...over }), parent_task_id });

  test("follows the permission of the task", () => {
    expect(partOf()).toEqual({ open: true, lock: null });
    expect(partOf({ can_edit: false, can_change_context: false })).toEqual({
      open: false,
      lock: null,
    });
  });

  test("a sub-task follows its parent task", () => {
    expect(partOf({ can_change_context: false }, "p")).toEqual({ open: false, lock: "subtask" });
  });

  test("a KPI of a closed year locks only this field", () => {
    expect(partOf({ can_change_context: false })).toEqual({ open: false, lock: "year_closed" });
  });

  test("the lock of the whole task comes first", () => {
    const closed = { can_edit: false, can_change_context: false };
    expect(partOf(closed, "p", "review")).toEqual({ open: false, lock: "review" });
    expect(partOf(closed, null, "done")).toEqual({ open: false, lock: "done" });
  });
});

describe("partOfChanges", () => {
  const inProject = {
    division_id: "d",
    context: { project_id: "p1", project_name: "One", kpi_id: null } as TaskDetail["context"],
  };
  const project = (id: string) => ({ kind: "project" as const, id, name: id, divisionId: "d" });

  test("a project and a KPI are never sent together", () => {
    expect(partOfChanges(inProject, { ...project("k1"), kind: "kpi" })).toEqual({
      project_id: null,
      kpi_id: "k1",
    });
    expect(partOfChanges(inProject, project("p2"))).toEqual({ project_id: "p2", kpi_id: null });
    expect(partOfChanges(inProject, { kind: "standalone" })).toEqual({
      project_id: null,
      kpi_id: null,
    });
  });

  test("the current choice saves nothing", () => {
    expect(partOfChanges(inProject, project("p1"))).toBeNull();
  });
});

describe("canToggleReviewRequired", () => {
  const can = (over: Partial<TaskPermissions> = {}, status: TaskStatus = "todo") =>
    canToggleReviewRequired(task(status, over));

  test("only when the review requirement can be changed", () => {
    expect(can()).toBe(true);
    expect(can({ can_change_review_required: false })).toBe(false);
    expect(can({ can_edit: false })).toBe(false);
    expect(can({}, "done")).toBe(false);
  });
});

describe("people of the task", () => {
  test("inherited reviewers are not the task's own", () => {
    const reviewers = [person("a")];
    expect(ownReviewers({ reviewers, reviewer_source: "supervisors" })).toEqual([]);
    expect(ownReviewers({ reviewers, reviewer_source: null })).toEqual([]);
    expect(ownReviewers({ reviewers, reviewer_source: "task" })).toEqual(reviewers);
  });

  test("supporting PICs are saved behind the primary", () => {
    const assignees = [person("b"), person("a", true)];
    expect(picsWithSupporting({ assignees }, [person("c"), person("b")])).toEqual(["a", "c", "b"]);
    expect(picsWithSupporting({ assignees }, [])).toEqual(["a"]);
  });
});

describe("resolveTextConflict", () => {
  const base = { version: 1, text: "old" };

  test("same text as opened is sent again with the new version", () => {
    const latest = { version: 4, text: "old" };
    expect(resolveTextConflict(base, latest, "mine")).toEqual({ kind: "retry", base: latest });
  });

  test("another text asks and continues from the latest", () => {
    const latest = { version: 4, text: "theirs" };
    expect(resolveTextConflict(base, latest, "mine")).toEqual({ kind: "ask", base: latest });
  });

  test("the typed text already saved needs nothing", () => {
    expect(resolveTextConflict(base, { version: 4, text: "mine" }, "mine")).toEqual({
      kind: "saved",
    });
  });
});

describe("saveText", () => {
  const stale = new Error("stale");
  const run = (server: { version: number; text: string }, typed: string, moves = 0) => {
    const sent: number[] = [];
    let left = moves;
    const result = saveText({
      base: { version: 1, text: "old" },
      typed,
      send: (version) => {
        sent.push(version);
        if (left > 0) {
          left--;
          server.version++;
        }
        return version === server.version ? Promise.resolve() : Promise.reject(stale);
      },
      latest: () => Promise.resolve({ ...server }),
      isConflict: (e) => e === stale,
    });
    return { result, sent };
  };

  test("sends the version from when the editor opened", async () => {
    const { result, sent } = run({ version: 1, text: "old" }, "mine");
    expect(await result).toEqual({ kind: "saved" });
    expect(sent).toEqual([1]);
  });

  test("a change elsewhere in the task is retried once", async () => {
    const { result, sent } = run({ version: 5, text: "old" }, "mine");
    expect(await result).toEqual({ kind: "saved" });
    expect(sent).toEqual([1, 5]);
  });

  test("a changed text is never overwritten without asking", async () => {
    const { result, sent } = run({ version: 5, text: "theirs" }, "mine");
    expect(await result).toEqual({ kind: "ask", base: { version: 5, text: "theirs" } });
    expect(sent).toEqual([1]);
  });

  test("gives up when the task keeps changing", async () => {
    const { result, sent } = run({ version: 1, text: "old" }, "mine", 10);
    expect(result).rejects.toBe(stale);
    await result.catch(() => undefined);
    expect(sent).toHaveLength(4);
  });

  test("other errors are not retried", async () => {
    const failure = new Error("offline");
    const result = saveText({
      base: { version: 1, text: "old" },
      typed: "mine",
      send: () => Promise.reject(failure),
      latest: () => Promise.reject(new Error("not asked")),
      isConflict: () => false,
    });
    expect(result).rejects.toBe(failure);
  });
});

describe("fieldSaving", () => {
  test("the changed field is saving and the others are blocked", () => {
    expect(fieldSaving([], ["priority"])).toBe("idle");
    expect(fieldSaving([{ priority: "high" }], ["priority"])).toBe("saving");
    expect(fieldSaving([{ priority: "high" }], ["due_date"])).toBe("blocked");
    expect(fieldSaving([{ start_date: null }], ["start_date"])).toBe("saving");
    expect(fieldSaving([{}], ["priority"])).toBe("blocked");
  });
});
