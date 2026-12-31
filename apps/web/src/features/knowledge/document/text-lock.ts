export type TextLock = {
  held: () => boolean;
  whileHeld: <R>(task: () => Promise<R>) => Promise<R>;
};

export function createTextLock(
  show: (held: boolean) => void,
  rememberFocus: () => () => void,
): TextLock {
  let holders = 0;
  return {
    held: () => holders > 0,
    whileHeld: async (task) => {
      const focusBack = rememberFocus();
      holders += 1;
      if (holders === 1) show(true);
      try {
        return await task();
      } finally {
        holders -= 1;
        if (holders === 0) show(false);
        focusBack();
      }
    },
  };
}
