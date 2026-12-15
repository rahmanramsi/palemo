import { useLingui } from "@lingui/react/macro";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import { useNewDocument } from "@/features/knowledge/editor/use-new-document";
import { EmptyState } from "@/shared/async/empty-state";
import { LoadingStatus } from "@/shared/async/skeletons";

const route = getRouteApi("/_app/knowledge/new");

export function KnowledgeNewDocumentPage() {
  const { t } = useLingui();
  const { template = "blank" } = route.useSearch();
  const { start } = useNewDocument({ replace: true });
  const [failed, setFailed] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void start(template).then((ok) => setFailed(!ok));
  }, [start, template]);

  if (!failed) return <LoadingStatus />;
  return (
    <EmptyState
      kind="no-data"
      title={t`Document couldn’t be created`}
      action={
        <Link to="/knowledge" className={buttonVariants({ variant: "outline" })}>
          {t`Back to Knowledge`}
        </Link>
      }
    />
  );
}
