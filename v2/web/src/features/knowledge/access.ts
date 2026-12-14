// Display-only write access (the API enforces it: POST /knowledge → 403/404).
// - Whether to offer "Write article": `/me.permissions.create_knowledge` (contract flag).
// - Which divisions to offer in the editor: `Division.permissions.can_create_knowledge` on the
//   shared division lookup (knowledge-create-page.tsx). It only narrows a select.
import { useSession } from "@/app/session";

export type KnowledgeAccess = {
  canWrite: boolean;
  /** The user's own division (first membership): only the default choice, never a permission. */
  homeDivisionId: string | undefined;
};

export function useKnowledgeAccess(): KnowledgeAccess {
  const { me } = useSession();
  return {
    // Fail closed while /me is unknown.
    canWrite: me?.permissions.create_knowledge === true,
    homeDivisionId: me?.member_division_ids[0] ?? me?.supervised_division_ids[0],
  };
}
