import { useQueryClient } from "@tanstack/react-query";

import {
  createMyPin,
  deleteMyPin,
  getListMyPinsQueryKey,
  moveMyPin,
  useListMyPins,
} from "@/api/generated/endpoints/me/me";
import type { Pin } from "@/api/generated/model/pin";
import type { PinCreate } from "@/api/generated/model/pinCreate";
import type { PinItemType } from "@/api/generated/model/pinItemType";
import type { PinList } from "@/api/generated/model/pinList";
import { useSession } from "@/app/session";
import { findPin, sortPins, type PinMovePlan } from "@/app/shell/pins-section/model";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";

const PINS_STALE_MS = 60_000;

const selectPins = (data: PinList): Pin[] => sortPins(data.items);

export function usePins(divisionId: string | null | undefined) {
  return useListMyPins(
    { division_id: divisionId ?? "" },
    { query: { enabled: Boolean(divisionId), staleTime: PINS_STALE_MS, select: selectPins } },
  );
}

export function usePinActions(divisionId: string | null | undefined) {
  const queryClient = useQueryClient();
  const showError = useActionErrorToast();
  const params = { division_id: divisionId ?? "" };
  const listKey = getListMyPinsQueryKey(params);
  const refresh = () => queryClient.invalidateQueries({ queryKey: listKey });
  const create = useIdempotentAction((body: PinCreate, key: string) =>
    createMyPin(body, params, { "Idempotency-Key": key }),
  );

  const pin = async (itemType: PinItemType, itemId: string) => {
    if (!divisionId) return;
    try {
      const created = await create({ item_type: itemType, item_id: itemId });
      queryClient.setQueryData<PinList>(listKey, (old) =>
        old && !old.items.some((item) => item.id === created.id)
          ? { ...old, items: [...old.items, created] }
          : old,
      );
    } catch (error) {
      showError(error, refresh);
    } finally {
      void refresh();
    }
  };

  const unpin = async (pinId: string) => {
    if (!divisionId) return;
    await queryClient.cancelQueries({ queryKey: listKey });
    const previous = queryClient.getQueryData<PinList>(listKey);
    queryClient.setQueryData<PinList>(listKey, (old) =>
      old ? { ...old, items: old.items.filter((item) => item.id !== pinId) } : old,
    );
    try {
      await deleteMyPin(pinId, params);
    } catch (error) {
      if (previous) queryClient.setQueryData(listKey, previous);
      showError(error, refresh);
    } finally {
      void refresh();
    }
  };

  const move = async (plan: PinMovePlan<Pin>) => {
    if (!divisionId) return;
    await queryClient.cancelQueries({ queryKey: listKey });
    const previous = queryClient.getQueryData<PinList>(listKey);
    queryClient.setQueryData<PinList>(listKey, (old) =>
      old
        ? {
            ...old,
            items: old.items.map((item) =>
              item.id === plan.pinId ? { ...item, position: plan.position } : item,
            ),
          }
        : old,
    );
    try {
      await moveMyPin(
        { pin_id: plan.pinId, after_id: plan.afterId, before_id: plan.beforeId },
        params,
      );
    } catch (error) {
      if (previous) queryClient.setQueryData(listKey, previous);
      showError(error, refresh);
    } finally {
      void refresh();
    }
  };

  return { pin, unpin, move };
}

export function usePinToggle(itemType: PinItemType, itemId: string) {
  const { me } = useSession();
  const divisionId = me?.active_division_id;
  const pins = usePins(divisionId);
  const actions = usePinActions(divisionId);
  const existing = findPin(pins.data, itemType, itemId);
  return {
    ready: pins.isSuccess,
    pinned: existing !== null,
    toggle: () => (existing ? actions.unpin(existing.id) : actions.pin(itemType, itemId)),
  };
}
