import { useNavigate, useRouter } from "@tanstack/react-router";

type Patch = Record<string, unknown>;

export function usePanelHistory(param: string) {
  const navigate = useNavigate();
  const router = useRouter();
  const change = (patch: Patch) => ((prev: Patch) => ({ ...prev, ...patch })) as never;
  const isOpen = () => (router.state.location.search as Patch)[param] !== undefined;
  const openedHere = () => router.state.location.state.palemoOverlay === param;
  const replace = (patch: Patch) =>
    navigate({
      to: ".",
      search: change(patch),
      state: (prev) => prev,
      replace: true,
      resetScroll: false,
    });
  return {
    show: (patch: Patch) =>
      isOpen()
        ? replace(patch)
        : navigate({
            to: ".",
            search: change(patch),
            state: (prev) => ({ ...prev, palemoOverlay: param }),
            resetScroll: false,
          }),
    replace,
    close: (patch: Patch) => {
      if (openedHere() && window.history.length > 1) {
        router.history.back();
        return;
      }
      void replace(patch);
    },
  };
}
