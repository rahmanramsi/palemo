const maxPending = 100;

export type EchoGuard = {
  current: () => string;
  sent: (value: string) => void;
  replaces: (value: string) => boolean;
};

export function createEchoGuard(initial: string): EchoGuard {
  let known = initial;
  let pending: string[] = [];
  return {
    current: () => known,
    sent: (value) => {
      known = value;
      pending.push(value);
      if (pending.length > maxPending) pending.shift();
    },
    replaces: (value) => {
      if (value === known) {
        pending = [];
        return false;
      }
      const echo = pending.indexOf(value);
      if (echo >= 0) {
        pending.splice(0, echo + 1);
        return false;
      }
      known = value;
      pending = [];
      return true;
    },
  };
}
