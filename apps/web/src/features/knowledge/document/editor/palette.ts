import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export const highlightColors: readonly { color: string; label: MessageDescriptor }[] = [
  { color: "#ffff00", label: msg`Yellow` },
  { color: "#00ff00", label: msg`Green` },
  { color: "#00ffff", label: msg`Turquoise` },
  { color: "#ff00ff", label: msg`Pink` },
  { color: "#ffc000", label: msg`Orange` },
  { color: "#d9d9d9", label: msg`Gray` },
];

export const textColors: typeof highlightColors = [
  { color: "#595959", label: msg`Gray` },
  { color: "#c00000", label: msg`Red` },
  { color: "#c55a11", label: msg`Orange` },
  { color: "#7f6000", label: msg`Olive` },
  { color: "#1e7b4f", label: msg`Green` },
  { color: "#1f7a8c", label: msg`Teal` },
  { color: "#0563c1", label: msg`Blue` },
  { color: "#1f3864", label: msg`Dark blue` },
  { color: "#5b2c83", label: msg`Purple` },
  { color: "#b0307a", label: msg`Pink` },
];
