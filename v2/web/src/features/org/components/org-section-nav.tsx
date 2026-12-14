import { useLingui } from "@lingui/react/macro";

import { useCanManageTenant } from "@/features/org/use-can-manage-org";
import { SectionNav, SectionNavLink } from "@/shared/components/section-nav";

/**
 * Links between the organization's sibling pages (IA-19, IA-36). "Settings" only with
 * `manage_tenant` (display only; the API decides).
 */
export function OrgSectionNav() {
  const { t } = useLingui();
  const canManageTenant = useCanManageTenant();
  if (!canManageTenant) return null;
  return (
    <SectionNav label={t`Organization`} className="-mt-2 mb-6 md:mb-8">
      <SectionNavLink to="/org" activeOptions={{ exact: true }}>
        {t`Divisions`}
      </SectionNavLink>
      <SectionNavLink to="/org/settings">{t`Settings`}</SectionNavLink>
    </SectionNav>
  );
}
