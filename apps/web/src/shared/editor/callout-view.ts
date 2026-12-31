import type { NodeConfig } from "@tiptap/core";

import type { CalloutKind } from "@/shared/lib/markdown-blocks";
import { markdownClass } from "@/shared/lib/markdown-classes";

export function calloutView(
  labelOf: (kind: CalloutKind) => Element | undefined,
): NonNullable<NodeConfig["addNodeView"]> {
  return () =>
    ({ node }) => {
      const kind = node.attrs["kind"] as CalloutKind;
      const dom = document.createElement("aside");
      dom.className = markdownClass.callout;
      dom.dataset["callout"] = kind;
      const label = labelOf(kind)?.cloneNode(true) as HTMLElement | undefined;
      if (label) {
        label.contentEditable = "false";
        dom.append(label);
      }
      const contentDOM = document.createElement("div");
      contentDOM.className = markdownClass.calloutBody;
      dom.append(contentDOM);
      return {
        dom,
        contentDOM,
        update: (next) => next.type === node.type && next.attrs["kind"] === kind,
      };
    };
}
