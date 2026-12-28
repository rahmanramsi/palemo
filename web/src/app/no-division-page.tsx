import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { Building2Icon } from "lucide-react";

import { usePageTitleOverride } from "@/app/shell/use-page-title";
import { EmptyState } from "@/shared/async/empty-state";
import { PageFrame } from "@/shared/components/page-frame";

const title = msg`Home`;

export function NoDivisionPage() {
  const { t, i18n } = useLingui();
  usePageTitleOverride(title);
  return (
    <PageFrame title={i18n._(title)}>
      <EmptyState
        kind="no-data"
        icon={<Building2Icon aria-hidden="true" className="size-5" />}
        title={t`No division yet`}
      />
    </PageFrame>
  );
}
