type FindTarget = () => HTMLElement | null | undefined;

let claimed: FindTarget | null = null;

export function claimNavigationFocus(find: FindTarget): () => void {
  claimed = find;
  return () => {
    if (claimed === find) claimed = null;
  };
}

export function takeNavigationFocus(): HTMLElement | null {
  const find = claimed;
  claimed = null;
  return find?.() ?? null;
}
