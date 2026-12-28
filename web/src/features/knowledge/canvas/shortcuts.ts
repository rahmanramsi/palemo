const isApple = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

const APPLE_KEYS: Record<string, string> = {
  Mod: "⌘",
  Shift: "⇧",
  Alt: "⌥",
  Ctrl: "⌃",
  Enter: "↩",
};
const APPLE_ORDER = ["Ctrl", "Alt", "Shift", "Mod"];

export function shortcutLabel(keys: string, apple: boolean = isApple): string {
  const parts = keys.split("+");
  if (!apple) return parts.map((part) => (part === "Mod" ? "Ctrl" : part)).join("+");
  const modifiers = APPLE_ORDER.filter((name) => parts.includes(name));
  const rest = parts.filter((part) => !APPLE_ORDER.includes(part));
  return [...modifiers, ...rest].map((part) => APPLE_KEYS[part] ?? part).join("");
}

export function shortcutAttribute(keys: string, apple: boolean = isApple): string {
  return keys.replace("Mod", apple ? "Meta" : "Control").replace("Ctrl", "Control");
}

export function isRedoWithShift(event: KeyboardEvent): boolean {
  const mod = isApple ? event.metaKey : event.ctrlKey;
  return mod && event.shiftKey && !event.altKey && event.key.toLowerCase() === "z";
}

export const COMMENT_KEYS = "Mod+Alt+M";

export function isCommentShortcut(event: KeyboardEvent): boolean {
  const mod = isApple ? event.metaKey : event.ctrlKey;
  return mod && event.altKey && !event.shiftKey && event.code === "KeyM";
}

export const LINK_KEYS = "Mod+K";

export function isLinkShortcut(event: KeyboardEvent): boolean {
  const mod = isApple ? event.metaKey : event.ctrlKey;
  return mod && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k";
}

export function redoKeys(apple: boolean = isApple): string {
  return apple ? "Shift+Mod+Z" : "Mod+Y";
}

export const appleKeyboard = isApple;
