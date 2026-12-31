export const isApple =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export const holdsMod = (
  { metaKey, ctrlKey }: Pick<MouseEvent, "metaKey" | "ctrlKey">,
  onApple = isApple,
): boolean => (onApple ? metaKey : ctrlKey);
