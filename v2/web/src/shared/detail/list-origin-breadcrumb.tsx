import { DetailBreadcrumb } from "@/shared/detail/detail-page";
import { useListOriginCrumbs } from "@/shared/detail/origin-crumbs";

export function ListOriginBreadcrumb({ listArea, current }: { listArea: string; current: string }) {
  const crumbs = useListOriginCrumbs(listArea);
  return crumbs.length > 0 ? <DetailBreadcrumb crumbs={crumbs} current={current} /> : null;
}
