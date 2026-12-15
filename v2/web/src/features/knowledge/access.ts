import { useSession } from "@/app/session";

export type KnowledgeAccess = {
  canWrite: boolean;
  homeDivisionId: string | undefined;
};

export function useKnowledgeAccess(): KnowledgeAccess {
  const { me } = useSession();
  return {
    canWrite: me?.permissions.create_knowledge === true,
    homeDivisionId: me?.member_division_ids[0] ?? me?.supervised_division_ids[0],
  };
}
