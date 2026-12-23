import { describe, expect, test } from "bun:test";

import { toast } from "@/components/ui/toast-manager";
import {
  closeReviewNote,
  currentReviewNote,
  openReviewNote,
} from "@/features/tasks/board/review-note-store";

describe("review note request", () => {
  test("survives the opener unmounting until the toast action runs", () => {
    closeReviewNote();
    const request = { taskId: "t1", title: "Task", reviewId: "r1" };
    let addNote: (() => void) | undefined;
    const stop = (
      toast as unknown as {
        " subscribe": (
          l: (e: { action: string; options: Record<string, unknown> }) => void,
        ) => () => void;
      }
    )[" subscribe"]((e) => {
      if (e.action !== "add") return;
      const data = e.options.data as { secondaryAction?: { onClick: () => void } } | undefined;
      addNote = data?.secondaryAction?.onClick;
    });
    toast.add({
      title: "Submitted for review",
      data: { secondaryAction: { children: "Add note", onClick: () => openReviewNote(request) } },
    });
    stop();
    expect(currentReviewNote()).toBeNull();
    addNote?.();
    expect(currentReviewNote()).toEqual(request);
    closeReviewNote();
    expect(currentReviewNote()).toBeNull();
  });
});
