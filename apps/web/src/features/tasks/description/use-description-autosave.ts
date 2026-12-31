import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";

import { ifMatch, isVersionMismatchError } from "@/api/client";
import { updateTask } from "@/api/generated/endpoints/tasks/tasks";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import {
  createAutosave,
  type Autosave,
  type AutosaveState,
} from "@/features/tasks/description/autosave";
import { noteOwnTextSave, registerPendingText } from "@/features/tasks/description/pending-text";
import { saveText } from "@/features/tasks/edit-model";
import { textBaseOf } from "@/features/tasks/inline/use-direct-save";
import { fetchLatestTask, storeTask } from "@/features/tasks/queries";
import { DESCRIPTION_MAX } from "@/features/tasks/schemas";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";

const AUTOSAVE_DELAY_MS = 1500;

export function useDescriptionAutosave(task: TaskDetail): {
  autosave: Autosave;
  state: AutosaveState;
} {
  const queryClient = useQueryClient();
  const taskId = task.id;
  const [autosave] = useState(() =>
    createAutosave({
      base: textBaseOf(task, "description"),
      delayMs: AUTOSAVE_DELAY_MS,
      maxLength: DESCRIPTION_MAX,
      save: async (base, text) => {
        let version = base.version;
        const result = await saveText({
          base,
          typed: text,
          send: async (sent) => {
            const updated = await updateTask(
              taskId,
              { description: text === "" ? null : text },
              { "If-Match": ifMatch(sent) },
            );
            version = updated.version;
            noteOwnTextSave(taskId, sent, version);
            storeTask(queryClient, updated);
            void invalidateAfterTaskChange(queryClient, updated);
          },
          latest: async () => {
            const latest = textBaseOf(await fetchLatestTask(queryClient, taskId), "description");
            version = latest.version;
            return latest;
          },
          isConflict: isVersionMismatchError,
        });
        return result.kind === "saved" ? { kind: "saved", version } : result;
      },
    }),
  );
  const state = useSyncExternalStore(autosave.subscribe, autosave.get);

  useEffect(() => registerPendingText(taskId, autosave.flush), [taskId, autosave]);

  useEffect(() => {
    const flush = () => void autosave.flush();
    const flushWhenHidden = () => {
      if (document.visibilityState === "hidden") flush();
    };
    const holdWhenUnsaved = (event: BeforeUnloadEvent) => {
      if (!autosave.isUnsaved()) return;
      flush();
      event.preventDefault();
    };
    document.addEventListener("visibilitychange", flushWhenHidden);
    window.addEventListener("online", flush);
    window.addEventListener("beforeunload", holdWhenUnsaved);
    return () => {
      document.removeEventListener("visibilitychange", flushWhenHidden);
      window.removeEventListener("online", flush);
      window.removeEventListener("beforeunload", holdWhenUnsaved);
    };
  }, [autosave]);

  return { autosave, state };
}
