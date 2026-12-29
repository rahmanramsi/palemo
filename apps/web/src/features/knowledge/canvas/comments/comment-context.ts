import { createContext } from "react";

export type CommentTool = {
  groups: ReadonlySet<string>;
  comment: () => void;
};

export const CommentToolContext = createContext<CommentTool | null>(null);
