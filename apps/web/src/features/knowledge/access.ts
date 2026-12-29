import { useSession } from "@/app/session";

export type KnowledgeAccess = {
  canWrite: boolean;
  homeDivisionId: string | undefined;
};

export function useKnowledgeAccess(): KnowledgeAccess {
  const { me } = useSession();
  return {
    canWrite: me?.permissions.create_knowledge === true,
    homeDivisionId: me?.active_division_id ?? undefined,
  };
}
