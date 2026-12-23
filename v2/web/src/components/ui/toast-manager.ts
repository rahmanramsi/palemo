import type { Toast } from "@base-ui/react/toast";

type ToastManager = ReturnType<typeof Toast.createToastManager>;
type ManagerEvent = Parameters<Parameters<ToastManager[" subscribe"]>[0]>[0];
type Listener = (event: ManagerEvent) => void;

type ActionProps = { onClick?: (event: never) => void };

export type ToastSecondaryAction = { children: string; onClick: () => void };

let counter = 0;
const RECENT_IDS_KEPT = 50;

function createBufferedToastManager(): ToastManager & { closeAll: () => void } {
  const listeners = new Set<Listener>();
  const eventsBeforeFirstSubscriber: ManagerEvent[] = [];
  const recentIds: string[] = [];
  const emit = (event: ManagerEvent) => {
    if (listeners.size === 0) eventsBeforeFirstSubscriber.push(event);
    else listeners.forEach((listener) => listener(event));
  };
  const closingAfter = (onClick: ActionProps["onClick"], id: string) => (event: never) => {
    onClick?.(event);
    manager.close(id);
  };
  const manager = {
    " subscribe"(listener: Listener) {
      listeners.add(listener);
      eventsBeforeFirstSubscriber.splice(0).forEach((event) => listener(event));
      return () => {
        listeners.delete(listener);
      };
    },
    add(options: {
      id?: string;
      actionProps?: ActionProps;
      data?: { secondaryAction?: ToastSecondaryAction };
    }) {
      const id = options.id || `toast-${++counter}`;
      recentIds.push(id);
      if (recentIds.length > RECENT_IDS_KEPT) recentIds.shift();
      const actionProps = options.actionProps
        ? { ...options.actionProps, onClick: closingAfter(options.actionProps.onClick, id) }
        : undefined;
      const secondaryAction = options.data?.secondaryAction;
      const data = secondaryAction
        ? {
            ...options.data,
            secondaryAction: {
              ...secondaryAction,
              onClick: () => {
                secondaryAction.onClick();
                manager.close(id);
              },
            },
          }
        : undefined;
      emit({
        action: "add",
        options: {
          ...options,
          ...(actionProps ? { actionProps } : {}),
          ...(data ? { data } : {}),
          id,
          transitionStatus: "starting",
        },
      } as ManagerEvent);
      return id;
    },
    close(id: string) {
      emit({ action: "close", options: { id } } as ManagerEvent);
    },
    closeAll() {
      eventsBeforeFirstSubscriber.length = 0;
      recentIds.splice(0).forEach((id) => manager.close(id));
    },
    update(id: string, updates: object) {
      emit({ action: "update", options: { id, updates } } as ManagerEvent);
    },
    promise(promiseValue: Promise<unknown>, options: object) {
      let handled = promiseValue;
      emit({
        action: "promise",
        options: {
          ...options,
          promise: promiseValue,
          setPromise(promise: Promise<unknown>) {
            handled = promise;
          },
        },
      } as ManagerEvent);
      return handled;
    },
  };
  return manager as unknown as ToastManager & { closeAll: () => void };
}

export const toast = createBufferedToastManager();
