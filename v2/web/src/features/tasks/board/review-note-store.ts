import { useSyncExternalStore } from "react";

export type ReviewNoteRequest = { taskId: string; title: string; reviewId: string };

let current: ReviewNoteRequest | null = null;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((listener) => listener());

export function openReviewNote(request: ReviewNoteRequest) {
  current = request;
  emit();
}

export function closeReviewNote() {
  current = null;
  emit();
}

export function currentReviewNote() {
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useReviewNote() {
  return useSyncExternalStore(subscribe, currentReviewNote, currentReviewNote);
}
