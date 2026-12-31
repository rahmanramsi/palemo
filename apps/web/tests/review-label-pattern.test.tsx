import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeAll, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { Review } from "../src/api/generated/model/review";
import type { TaskComment } from "../src/api/generated/model/taskComment";
import { SessionProvider } from "../src/app/session";
import { conversationOf } from "../src/features/collaboration/conversation";
import { DecisionEvent, SubmissionEvent } from "../src/features/reviews/components/review-event";
import { closingDecision } from "../src/features/reviews/decision-model";
import { hasMixedScopes } from "../src/features/reviews/queue-scope";
import { safeMarkdownReady } from "../src/shared/lib/lazy-safe-markdown";

beforeAll(safeMarkdownReady);

const person = (id: string, name: string) => ({ id, name });

const review = (over: Partial<Review>): Review => ({
  id: "r1",
  task_id: "t1",
  submission_no: 1,
  status: "revision_requested",
  reviewer_scope: "supervisors",
  submitted_by: person("a", "Bagas Prakoso"),
  submitted_at: "2020-03-08T01:10:00Z",
  submit_notes: null,
  decided_by: person("b", "Ratih Anjani"),
  decided_at: "2020-03-09T10:05:00Z",
  decision_notes: "Fix the total",
  ...over,
});

const comment = (id: string, at: string) => ({ id, created_at: at }) as TaskComment;

type TaskOfEvent = Parameters<typeof SubmissionEvent>[0]["task"];

function render(value: Review) {
  i18n.loadAndActivate({ locale: "en", messages: {} });
  const task = {
    id: "t1",
    status: "in_progress",
    reviews: [value],
    assignees: [],
  };
  return renderToStaticMarkup(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={new QueryClient()}>
        <SessionProvider>
          <SubmissionEvent task={task as unknown as TaskOfEvent} review={value} />
          {value.decided_at ? <DecisionEvent review={value} at={value.decided_at} /> : null}
        </SessionProvider>
      </QueryClientProvider>
    </I18nProvider>,
  );
}

describe("review events in the conversation", () => {
  test("submission and decision each show an event, one person and one time", () => {
    const html = render(review({}));
    expect(html).toContain("Submission #1");
    expect(html).toContain("Revision requested");
    expect(html).toContain("Fix the total");
    expect(html.match(/data-slot="person-time"/g)).toHaveLength(2);
    expect(html.match(/<time/g)).toHaveLength(2);
    expect(html).not.toMatch(/ by /);
    expect(html).not.toContain("ago");
  });

  test("a withdrawn submission names no reviewer", () => {
    const html = render(review({ status: "withdrawn", decided_by: null, decision_notes: null }));
    expect(html).toContain("Submission withdrawn");
    expect(html).not.toContain("Ratih Anjani");
  });

  test("comments, submissions and decisions are ordered by time", () => {
    const entries = conversationOf({
      comments: [comment("c1", "2020-03-08T01:00:00Z"), comment("c2", "2020-03-08T09:00:00Z")],
      reviews: [review({})],
      hasOlderComments: false,
    });
    expect(entries.map((entry) => entry.kind)).toEqual([
      "comment",
      "submission",
      "comment",
      "decision",
    ]);
  });

  test("events older than the loaded comments wait for the older page", () => {
    const entries = conversationOf({
      comments: [comment("c2", "2020-03-08T09:00:00Z")],
      reviews: [review({})],
      hasOlderComments: true,
    });
    expect(entries.map((entry) => entry.kind)).toEqual(["comment", "decision"]);
  });
});

describe("decision that closed the task", () => {
  const at = "2020-03-10T08:00:00Z";

  test("a revision request never closes a task", () => {
    const task = {
      status: "done",
      completed_at: at,
      reviews: [review({})],
    } as const;
    expect(closingDecision({ ...task, reviews: [...task.reviews] })).toBeNull();
  });

  test("an approval closes the task only at its own completion time", () => {
    const approved = review({ status: "approved", decided_at: at });
    expect(
      closingDecision({
        status: "done",
        completed_at: at,
        reviews: [approved],
      }),
    ).toBe(approved);
    expect(
      closingDecision({
        status: "done",
        completed_at: "2020-03-11T08:00:00Z",
        reviews: [approved],
      }),
    ).toBeNull();
  });
});

describe("queue column", () => {
  test("shows only when rows differ", () => {
    const row = (reviewer_scope: Review["reviewer_scope"]) => ({
      reviewer_scope,
    });
    expect(hasMixedScopes([row("managers"), row("managers")])).toBe(false);
    expect(hasMixedScopes([row("managers"), row("supervisors")])).toBe(true);
  });
});
