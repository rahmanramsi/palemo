import { expect, test } from "bun:test";

import { toast } from "../src/components/ui/toast-manager";
import { closeUndoToasts, rememberUndoToast } from "../src/features/tasks/undo/undo-toasts";

test("a deleted task takes its earlier undo messages with it, once", () => {
  const closed: string[] = [];
  const stop = toast[" subscribe"]((event) => {
    if (event.action === "close") closed.push((event.options as { id: string }).id);
  });
  rememberUndoToast("a", "a1");
  rememberUndoToast("b", "b1");
  rememberUndoToast("a", "a2");
  closeUndoToasts("a");
  closeUndoToasts("a");
  expect(closed).toEqual(["a1", "a2"]);
  closeUndoToasts("b");
  expect(closed).toEqual(["a1", "a2", "b1"]);
  stop();
});
