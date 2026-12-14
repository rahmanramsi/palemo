// Where a new task goes. Tiny and type-only at runtime, so pages may import it eagerly; the dialog
// itself (`@/shared/tasks/create-task-dialog`) must be lazy-loaded.

/** A task under a KPI or project (division fixed by the parent) or a standalone task. */
export type TaskParent =
  | {
      kind: "standalone";
      /** Preselected division (e.g. `?division_id=`), if the user may use it. */ divisionId?:
        string | undefined;
    }
  | { kind: "project"; id: string; name: string; divisionId: string }
  | { kind: "kpi"; id: string; name: string; divisionId: string };
