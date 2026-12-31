import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

const routeApi = getRouteApi("/_app/my-kpis");

export function useLandOnRow({
  ready,
  hasMore,
  loadMore,
  openEarly,
}: {
  ready: boolean;
  hasMore: boolean;
  loadMore: () => void;
  openEarly: (kpiId: string) => boolean;
}) {
  const { kpi, checkin } = routeApi.useSearch();
  const navigate = useNavigate();
  useEffect(() => {
    if (!checkin || !ready) return;
    const wanted = checkin === "new" ? kpi : undefined;
    const row = wanted
      ? document.querySelector<HTMLElement>(`[data-entry-kpi="${wanted}"]`)
      : document.querySelector<HTMLElement>("[data-entry-kpi]");
    if (wanted && !row && hasMore) {
      loadMore();
      return;
    }
    if (wanted && !row) {
      void navigate({
        to: "/kpis/$kpiId",
        params: { kpiId: wanted },
        search: { checkin: "new" },
        replace: true,
      });
      return;
    }
    const input = row?.querySelector<HTMLElement>("[data-entry-input]");
    if (!input && wanted && openEarly(wanted)) return;
    row?.scrollIntoView({ block: "center" });
    void navigate({
      to: ".",
      search: (prev) => ({ ...prev, kpi: undefined, checkin: undefined }),
      replace: true,
      resetScroll: false,
    }).then(() =>
      (input ?? row?.querySelector<HTMLElement>("a[href]"))?.focus({ preventScroll: true }),
    );
  });
}
