import { describe, expect, test } from "bun:test";

import { ApiError } from "../src/api/client";
import {
  isAlreadyRestored,
  leavePage,
  lostParentOf,
  mayRestoreAgain,
} from "../src/features/tasks/undo/task-delete-model";

const failure = (status: number, code: string, field?: string) =>
  new ApiError({
    status,
    code,
    title: code,
    errors: field ? [{ field, code, message: code }] : [],
  });

describe("a refused restore", () => {
  test("names the parent that is gone", () => {
    expect(lostParentOf(failure(409, "task_parent_deleted", "parent_task_id"))).toBe("task");
    expect(lostParentOf(failure(409, "task_parent_deleted", "project_id"))).toBe("project");
    expect(lostParentOf(failure(409, "task_parent_deleted", "kpi_id"))).toBe("kpi");
    expect(lostParentOf(failure(409, "task_parent_deleted"))).toBeNull();
    expect(lostParentOf(failure(409, "project_closed", "project_id"))).toBeNull();
  });

  test("can be sent again only when the server may still accept it", () => {
    expect(mayRestoreAgain(failure(0, "network_error"))).toBe(true);
    expect(mayRestoreAgain(failure(503, "unavailable"))).toBe(true);
    expect(mayRestoreAgain(failure(429, "rate_limited"))).toBe(true);
    expect(mayRestoreAgain(failure(422, "undo_expired"))).toBe(false);
    expect(mayRestoreAgain(failure(412, "version_mismatch"))).toBe(false);
  });

  test("counts as done when the task is already back", () => {
    expect(isAlreadyRestored(failure(409, "invalid_status_transition"))).toBe(true);
    expect(isAlreadyRestored(failure(409, "project_closed"))).toBe(false);
  });
});

function fakeRouter(entries: string[]) {
  const listeners = new Set<() => void>();
  const visited: string[] = [];
  const at = (index: number, pathname = entries[index] ?? "") => ({
    location: { pathname, state: { __TSR_index: index } },
  });
  const router = {
    state: at(entries.length - 1),
    subscribe: (_event: string, listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    history: {
      back: () => {
        router.state = at(router.state.location.state.__TSR_index - 1);
        visited.push(router.state.location.pathname);
        listeners.forEach((listener) => listener());
      },
    },
  };
  const replace = (pathname: string) => {
    router.state = at(router.state.location.state.__TSR_index, pathname);
    visited.push(pathname);
    listeners.forEach((listener) => listener());
  };
  return { router, replace, visited, listeners };
}

function leave(entries: string[], page = "/tasks/t1") {
  const fake = fakeRouter(entries);
  let left = 0;
  leavePage(fake.router as never, page, {
    fallback: () => fake.replace("/tasks"),
    onLeft: () => (left += 1),
  });
  return { ...fake, left };
}

describe("leaving the page of a deleted task", () => {
  test("goes back to the page before it", () => {
    const { visited, left, listeners } = leave(["/inbox", "/tasks/t1"]);
    expect(visited).toEqual(["/inbox"]);
    expect(left).toBe(1);
    expect(listeners.size).toBe(0);
  });

  test("skips earlier entries of the same task", () => {
    expect(leave(["/reviews", "/tasks/t1", "/tasks/t1"]).visited.at(-1)).toBe("/reviews");
  });

  test("falls back to the list when nothing came before", () => {
    expect(leave(["/tasks/t1"]).visited).toEqual(["/tasks"]);
    expect(leave(["/tasks/t1", "/tasks/t1"]).visited.at(-1)).toBe("/tasks");
  });

  test("moves nobody who already went elsewhere", () => {
    const { visited, left } = leave(["/tasks/t1", "/projects"]);
    expect(visited).toEqual([]);
    expect(left).toBe(1);
  });
});
