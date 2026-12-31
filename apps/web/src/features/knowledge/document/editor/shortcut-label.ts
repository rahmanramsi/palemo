import { isApple } from "@/features/knowledge/document/editor/platform";

const appleSigns: Readonly<Record<string, string>> = { Mod: "⌘", Shift: "⇧", Alt: "⌥" };

export function shortcutLabel(keys: string): string {
  const parts = keys.split("+");
  if (!isApple) return parts.map((part) => (part === "Mod" ? "Ctrl" : part)).join("+");
  return parts.map((part) => appleSigns[part] ?? part).join("");
}
