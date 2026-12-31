import { useLayoutEffect, type RefObject } from "react";

function surroundingsOf(root: HTMLElement): HTMLElement[] {
  const surroundings: HTMLElement[] = [];
  let element: HTMLElement = root;
  while (element.id !== "main" && element.parentElement && element !== document.body) {
    for (const sibling of element.parentElement.children)
      if (sibling !== element && sibling instanceof HTMLElement) surroundings.push(sibling);
    element = element.parentElement;
  }
  return element.id === "main" ? surroundings : [];
}

export function usePhoneReader(
  rootRef: RefObject<HTMLElement | null>,
  readerRef: RefObject<HTMLElement | null>,
  covering: boolean,
) {
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!covering || !root) return;
    const covered = surroundingsOf(root).filter((element) => !element.inert);
    for (const element of covered) element.inert = true;
    return () => {
      for (const element of covered) element.inert = false;
    };
  }, [rootRef, covering]);

  useLayoutEffect(() => {
    const reader = readerRef.current;
    const view = window.visualViewport;
    if (!covering || !reader || !view) return;
    const fit = () => {
      if (view.scale !== 1) return;
      reader.style.height = `${view.height}px`;
      reader.style.top = `${view.offsetTop}px`;
    };
    fit();
    view.addEventListener("resize", fit);
    view.addEventListener("scroll", fit);
    return () => {
      view.removeEventListener("resize", fit);
      view.removeEventListener("scroll", fit);
      reader.style.removeProperty("height");
      reader.style.removeProperty("top");
    };
  }, [readerRef, covering]);
}
