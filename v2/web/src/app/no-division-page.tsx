import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { Building2Icon } from "lucide-react";

import { usePageTitleOverride } from "@/app/shell/use-page-title";
import { EmptyState } from "@/shared/async/empty-state";
import { PageHeader } from "@/shared/components/page";

const title = msg`Home`;

export function NoDivisionPage() {
  const { t } = useLingui();
  usePageTitleOverride(title);
  return (
    <>
      <PageHeader title={title} />
      <EmptyState
        kind="no-data"
        icon={<Building2Icon aria-hidden="true" className="size-5" />}
        title={t`No division yet`}
      />
    </>
  );
}
