import { useLingui } from "@lingui/react/macro";

import { SectionNav, SectionNavLink } from "@/shared/components/section-nav";

/** Links between the Ecopa integration's sibling pages (IA-19, IA-36): Configuration, Account sync. */
export function EcopaSectionNav() {
  const { t } = useLingui();
  return (
    <SectionNav label={t`Ecopa integration`} className="-mt-2 mb-6 md:mb-8">
      <SectionNavLink to="/platform/ecopa" activeOptions={{ exact: true }}>
        {t`Configuration`}
      </SectionNavLink>
      <SectionNavLink to="/platform/ecopa/sync">{t`Account sync`}</SectionNavLink>
    </SectionNav>
  );
}
