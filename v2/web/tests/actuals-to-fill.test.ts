import { expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";

import { getListKpisQueryKey } from "../src/api/generated/endpoints/kpis/kpis";
import { getGetMyActualsToFillCountQueryKey } from "../src/api/generated/endpoints/me/me";
import { actualsToFillQueryKey } from "../src/features/my-kpis/actuals-to-fill";
import { invalidateAfterCheckins } from "../src/features/objectives/checkins";
import { invalidateObjectiveLists } from "../src/features/objectives/queries";

const DIVISION = "d1";

test("the count refreshes with the KPI lists, after saving actuals and after KPI changes", async () => {
  const [countUrl] = getGetMyActualsToFillCountQueryKey({ division_id: DIVISION });
  expect(countUrl).toBe("/api/v1/me/kpis/actuals-to-fill-count");
  const changes = [
    (client: QueryClient) => client.invalidateQueries({ queryKey: getListKpisQueryKey() }),
    (client: QueryClient) =>
      invalidateAfterCheckins(client, [{ id: "k1", objective_id: "o1", division_id: DIVISION }]),
    (client: QueryClient) => invalidateObjectiveLists(client),
  ];
  for (const change of changes) {
    const client = new QueryClient();
    client.setQueryData(actualsToFillQueryKey(DIVISION), { count: 3 });
    await change(client);
    expect(client.getQueryState(actualsToFillQueryKey(DIVISION))?.isInvalidated).toBe(true);
  }
});
