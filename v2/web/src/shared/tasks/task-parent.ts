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
      reviewRequired?: boolean | undefined;
    }
  | {
      kind: "kpi";
      id: string;
      name: string;
      divisionId: string;
      reviewRequired?: boolean | undefined;
    };
