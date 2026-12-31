export type TaskParent =
  | {
      kind: "standalone";
      divisionId?: string | undefined;
    }
  | {
      kind: "project";
      id: string;
      name: string;
      divisionId: string;
    }
  | {
      kind: "kpi";
      id: string;
      name: string;
      divisionId: string;
    };
