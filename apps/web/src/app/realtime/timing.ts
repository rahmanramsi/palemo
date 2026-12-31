const FIRST_FLUSH_MS = 250;
const FLUSH_GAP_MS = 3_000;
const SEARCH_FLUSH_GAP_MS = 8_000;
const SIGNAL_SPREAD_MS = 3_000;
const RESYNC_SPREAD_MS = 8_000;
const HIDDEN_RESYNC_SPREAD_MS = 30_000;
const RECONNECT_MIN_MS = 2_000;
const RECONNECT_SPREAD_MS = 4_000;
const FALLBACK_POLL_MS = 60_000;
const FALLBACK_RETRY_MS = 120_000;

export type Flush = {
  sinceLastFlush: number;
  searching: boolean;
  share: number;
};

export function flushDelay({ sinceLastFlush, searching, share }: Flush): number {
  const gap = searching ? SEARCH_FLUSH_GAP_MS : FLUSH_GAP_MS;
  return Math.max(FIRST_FLUSH_MS + share * SIGNAL_SPREAD_MS, gap - sinceLastFlush);
}

export function resyncDelay(visible: boolean, share: number): number {
  return FIRST_FLUSH_MS + share * (visible ? RESYNC_SPREAD_MS : HIDDEN_RESYNC_SPREAD_MS);
}

export const sessionCheckDelay = (share: number): number => share * SIGNAL_SPREAD_MS;

export const reconnectDelay = (share: number): number =>
  RECONNECT_MIN_MS + share * RECONNECT_SPREAD_MS;

const aroundMean = (mean: number, share: number) => mean * (0.75 + share / 2);

export const pollDelay = (share: number): number => aroundMean(FALLBACK_POLL_MS, share);

export const retryDelay = (share: number): number => aroundMean(FALLBACK_RETRY_MS, share);
