import type { Toast } from "@base-ui/react/toast";

type ToastManager = ReturnType<typeof Toast.createToastManager>;
type ManagerEvent = Parameters<Parameters<ToastManager[" subscribe"]>[0]>[0];
type Listener = (event: ManagerEvent) => void;

let counter = 0;

/**
 * Same contract as Base UI `Toast.createToastManager()`, but events emitted before a provider
 * subscribes are queued and replayed on subscribe. The Toaster (toast.tsx) is lazily mounted after
 * first paint, so this module is all the entry chunk carries; early toasts are not lost.
 */
function createBufferedToastManager(): ToastManager {
  const listeners = new Set<Listener>();
  const queue: ManagerEvent[] = [];
  const emit = (event: ManagerEvent) => {
    if (listeners.size === 0) queue.push(event);
    else listeners.forEach((listener) => listener(event));
  };
  const manager = {
    " subscribe"(listener: Listener) {
      listeners.add(listener);
      queue.splice(0).forEach((event) => listener(event));
      return () => {
        listeners.delete(listener);
      };
    },
    add(options: { id?: string }) {
      const id = options.id || `toast-${++counter}`;
      emit({
        action: "add",
        options: { ...options, id, transitionStatus: "starting" },
      } as ManagerEvent);
      return id;
    },
    close(id: string) {
      emit({ action: "close", options: { id } } as ManagerEvent);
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
  return manager as unknown as ToastManager;
}

/** App-wide toast manager: `toast.add({ title, type })`. Import this, not toast.tsx. */
export const toast = createBufferedToastManager();
