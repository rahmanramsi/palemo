import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";

import { navigationFor, type NavItem } from "@/app/navigation";
import { areaOfOrigin, listPathOfOrigin, type NavigationOrigin } from "@/app/navigation-origin";
import { useSession } from "@/app/session";
import { useNavigationOrigin } from "@/app/shell/use-page-title";
import type { DetailCrumb } from "@/shared/detail/detail-page";
import { recallListSearch } from "@/shared/lib/list-memory";
import { useDivisionLookup } from "@/shared/lookups/divisions";

type DivisionNameOf = (id: string) => string | undefined;

function useOverviewDivisionNames(origin: NavigationOrigin | null): DivisionNameOf {
  const lookup = useDivisionLookup({
    enabled: origin === "overview" || origin === "overdue-tasks",
  });
  return (id) => lookup.data?.byId.get(id)?.name;
}

export interface OriginDivision {
  id: string;
  name?: string | null | undefined;
}

function divisionOfOwnerCrumbs(crumbs: readonly DetailCrumb[]): OriginDivision | undefined {
  for (const crumb of crumbs) {
    const search = crumb.link.search;
    const id =
      crumb.link.to === "/division" && search && typeof search === "object"
        ? (search as { division?: unknown }).division
        : undefined;
    if (typeof id === "string") return { id, name: crumb.label };
  }
  return undefined;
}

function rememberedOverdueDivision(): string | undefined {
  const { division } = recallListSearch<{ division?: unknown }>("/overview/overdue-tasks", {});
  return typeof division === "string" ? division : undefined;
}

function divisionOverviewLabel(
  division: OriginDivision | undefined,
  id: string,
  nameOf: DivisionNameOf,
  i18n: I18n,
) {
  const name = (division?.id === id ? division.name : undefined) || nameOf(id);
  return name ? i18n._(msg`${name} overview`) : i18n._(msg`Division overview`);
}

export function useListOriginCrumbs(listArea: string): DetailCrumb[] {
  const { i18n } = useLingui();
  const { role, me } = useSession();
  const origin = useNavigationOrigin();
  const nameOf = useOverviewDivisionNames(origin);
  if (!origin || areaOfOrigin[origin] === listArea) return [];
  const nav = navigationFor(role, me?.permissions);
  const areaItem = [...nav.primary, ...nav.secondary, ...nav.installation].find(
    (item) => item.to === areaOfOrigin[origin],
  );
  return areaItem ? crumbsFor(origin, areaItem, undefined, nameOf, i18n) : [];
}

export function useOriginCrumbs(
  ownerCrumbs: DetailCrumb[],
  recordDivision?: OriginDivision,
): DetailCrumb[] {
  const { i18n } = useLingui();
  const { role, me } = useSession();
  const origin = useNavigationOrigin();
  const nameOf = useOverviewDivisionNames(origin);
  if (!origin) return ownerCrumbs;
  const listPath = listPathOfOrigin(origin);
  if (ownerCrumbs[0]?.link.to === listPath) return ownerCrumbs;
  const nav = navigationFor(role, me?.permissions);
  const areaItem = [...nav.primary, ...nav.secondary, ...nav.installation].find(
    (item) => item.to === areaOfOrigin[origin],
  );
  if (!areaItem) return ownerCrumbs;
  const division = recordDivision ?? divisionOfOwnerCrumbs(ownerCrumbs);
  return crumbsFor(origin, areaItem, division, nameOf, i18n);
}

function crumbsFor(
  origin: NavigationOrigin,
  area: NavItem,
  division: OriginDivision | undefined,
  nameOf: DivisionNameOf,
  i18n: I18n,
): DetailCrumb[] {
  const areaLabel = i18n._(area.label);
  if (origin === "overdue-tasks") {
    const overview: DetailCrumb = { label: areaLabel, link: { to: "/overview" } };
    const divisionId = division?.id ?? rememberedOverdueDivision();
    if (!divisionId) return [overview];
    return [
      overview,
      {
        label: divisionOverviewLabel(division, divisionId, nameOf, i18n),
        link: { to: "/overview", search: { division: divisionId } },
      },
      {
        label: i18n._(msg`Overdue tasks`),
        link: { to: "/overview/overdue-tasks", search: { division: divisionId } },
      },
    ];
  }
  if (origin === "overview") {
    const remembered = recallListSearch<{ division?: unknown; year?: unknown }>("/overview", {});
    const divisionId = typeof remembered.division === "string" ? remembered.division : undefined;
    const year = typeof remembered.year === "number" ? remembered.year : undefined;
    const overview: DetailCrumb = {
      label: areaLabel,
      link: { to: "/overview", search: year ? { year } : {} },
    };
    if (!divisionId) return [overview];
    return [
      overview,
      {
        label: divisionOverviewLabel(division, divisionId, nameOf, i18n),
        link: { to: "/overview", search: { division: divisionId, ...(year ? { year } : {}) } },
      },
    ];
  }
  if (origin === "division" && division) {
    return [
      {
        label: division.name || areaLabel,
        link: { to: "/division", search: { division: division.id } },
      },
    ];
  }
  return [{ label: areaLabel, link: { to: area.to, search: recallListSearch(area.to, {}) } }];
}
