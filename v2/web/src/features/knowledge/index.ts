// Public API of the knowledge feature (PLAN §5): other features import only from here.
// Pages are referenced directly by their routes (src/routes/_app/knowledge/*).
export { KindBadge, KnowledgeLink } from "@/features/knowledge/components/knowledge-cells";
export { knowledgeKindLabels } from "@/features/knowledge/labels";
export {
  KnowledgeLinksSection,
  type KnowledgeLinksSectionProps,
} from "@/features/knowledge/links/knowledge-links-section";
export {
  useKnowledgeLinkMutations,
  type KnowledgeLinkMutations,
} from "@/features/knowledge/links/mutations";
