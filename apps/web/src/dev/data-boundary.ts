import { createElement } from "react";
import { createRoot } from "react-dom/client";

import { queryClient } from "@/app/query-client";
import { DataToggle } from "@/dev/data-toggle";
import { readMode, writeMode, type DataMode } from "@/dev/mode";
import { shapeResponse } from "@/dev/shape";

let mode: DataMode | undefined;

function mountToggle(initial: DataMode): void {
  if (document.querySelector("[data-dev-data-root]")) return;
  const host = document.createElement("div");
  host.setAttribute("data-dev-data-root", "");
  document.body.append(host);
  createRoot(host).render(
    createElement(DataToggle, {
      initial,
      onChange: (next: DataMode) => {
        mode = next;
        writeMode(next);
        void queryClient.resetQueries();
      },
    }),
  );
}

export function shapeDevResponse(url: string, method: string, body: unknown): unknown {
  if (mode === undefined) {
    mode = readMode();
    mountToggle(mode);
  }
  return shapeResponse(mode, method, url, body);
}
