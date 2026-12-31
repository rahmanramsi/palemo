export interface PrefetchLimits {
  perWindow: number;
  windowMs: number;
  freshMs: number;
}

export const prefetchLimits: PrefetchLimits = { perWindow: 12, windowMs: 10_000, freshMs: 30_000 };

export function createPrefetchGate({ perWindow, windowMs, freshMs }: PrefetchLimits) {
  const askedAt = new Map<string, number>();
  let recent: number[] = [];
  return (key: string, now: number): boolean => {
    const asked = askedAt.get(key);
    if (asked !== undefined && now - asked < freshMs) return false;
    recent = recent.filter((at) => now - at < windowMs);
    if (recent.length >= perWindow) return false;
    recent.push(now);
    for (const [old, at] of askedAt) if (now - at >= freshMs) askedAt.delete(old);
    askedAt.set(key, now);
    return true;
  };
}
