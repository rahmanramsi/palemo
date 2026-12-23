import { Suspense } from "react";

import { closeReviewNote, useReviewNote } from "@/features/tasks/board/review-note-store";
import { lazyWithRetry } from "@/shared/lib/lazy";

const BoardNoteDialog = lazyWithRetry(() => import("@/features/tasks/board/board-note-dialog"));

export default function ReviewNoteHost() {
  const note = useReviewNote();
  if (!note) return null;
  return (
    <Suspense fallback={null}>
      <BoardNoteDialog
        key={note.reviewId}
        taskId={note.taskId}
        taskTitle={note.title}
        reviewId={note.reviewId}
        onClose={closeReviewNote}
      />
    </Suspense>
  );
}
