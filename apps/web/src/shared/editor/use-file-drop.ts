import { useEffect, useState, type DragEvent } from "react";

import { carriesFiles, takeFiles, type FileHandler } from "@/shared/editor/files";

export function useFileDrop(onFiles: FileHandler | undefined) {
  const [over, setOver] = useState(false);
  return {
    over,
    dropProps: {
      onDragOver: (event: DragEvent<HTMLElement>) => {
        if (!onFiles || !carriesFiles(event.dataTransfer)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        setOver(true);
      },
      onDragLeave: (event: DragEvent<HTMLElement>) => {
        const { relatedTarget } = event;
        if (relatedTarget instanceof Node && event.currentTarget.contains(relatedTarget)) return;
        setOver(false);
      },
      onDropCapture: () => setOver(false),
      onDrop: (event: DragEvent<HTMLElement>) => {
        if (!event.defaultPrevented) takeFiles(event, event.dataTransfer, "drop", onFiles);
      },
    },
  };
}

export function useRefuseStrayFiles() {
  useEffect(() => {
    let refused = false;
    const onDragOver = (event: globalThis.DragEvent) => {
      refused = !event.defaultPrevented && carriesFiles(event.dataTransfer);
      if (!refused || !event.dataTransfer) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "none";
    };
    const onDrop = (event: globalThis.DragEvent) => {
      if (refused) event.preventDefault();
      refused = false;
    };
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("drop", onDrop);
    };
  }, []);
}
