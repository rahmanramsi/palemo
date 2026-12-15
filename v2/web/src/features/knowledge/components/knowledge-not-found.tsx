import { useLingui } from "@lingui/react/macro";
import { DetailUnavailable } from "@/shared/detail/detail-states";
import { recallListSearch } from "@/shared/lib/list-memory";

export function KnowledgeNotFound() {
  const { t } = useLingui();
  return (
    <DetailUnavailable
      title={t`Knowledge not available`}
      list={{
        label: t`Go to Knowledge`,
        link: { to: "/knowledge", search: recallListSearch("/knowledge", {}) },
      }}
    />
  );
}
