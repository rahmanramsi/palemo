import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { CompassIcon, ShieldAlertIcon } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { Centered } from "@/app/error-pages";
import { homeFor, areasFor } from "@/app/shell/shell-model";
import { useSession } from "@/app/session";
import { usePageTitleOverride } from "@/app/shell/use-page-title";
import { PageFrame } from "@/shared/components/page-frame";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";

const unavailableTitle = msg`Page not available`;

export function NotFound({ embedded = false }: { embedded?: boolean }) {
  usePageTitleOverride(unavailableTitle);
  const { i18n } = useLinguiRuntime();
  const title = i18n._(unavailableTitle);
  const icon = <CompassIcon aria-hidden="true" className="size-5" />;
  if (embedded)
    return (
      <PageFrame title={title}>
        <Centered embedded icon={icon}>
          <p className="text-sm text-muted-foreground">
            <Trans>Doesn’t exist or can’t be opened</Trans>
          </p>
          <HomeLink />
        </Centered>
      </PageFrame>
    );
  return (
    <Centered icon={icon}>
      <h1 id={PAGE_HEADING_ID} tabIndex={-1} className="text-xl font-semibold">
        {title}
      </h1>
      <HomeLink />
    </Centered>
  );
}

function HomeLink() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const { role, me } = useSession();
  const home = homeFor(role);
  const item = areasFor(role, me).find((area) => area.to === home.to);
  const areaName = item ? i18n._(item.label) : undefined;
  return (
    <Link {...home} className={buttonVariants()}>
      {areaName ? t`Go to ${areaName}` : t`Go to home`}
    </Link>
  );
}

export function Forbidden({
  embedded = false,
}: {
  requestId?: string | undefined;
  embedded?: boolean;
}) {
  if (embedded) return <NotFound embedded />;
  return (
    <Centered icon={<ShieldAlertIcon aria-hidden="true" className="size-5" />}>
      <div className="grid gap-1">
        <h1 id={PAGE_HEADING_ID} tabIndex={-1} className="text-xl font-semibold">
          <Trans>You don’t have access</Trans>
        </h1>
        <p className="text-sm text-muted-foreground">
          <Trans>Access is granted by an admin</Trans>
        </p>
      </div>
      <Link to="/login" className={buttonVariants({ variant: "outline" })}>
        <Trans>Sign in with another account</Trans>
      </Link>
    </Centered>
  );
}
