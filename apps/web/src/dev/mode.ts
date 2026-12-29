export const DATA_MODES = ["demo", "worst", "empty", "one", "huge"] as const;
export type DataMode = (typeof DATA_MODES)[number];

const STORAGE_KEY = "palemo.dev.data";
const PARAM = "data";

function isMode(value: string | null): value is DataMode {
  return value !== null && (DATA_MODES as readonly string[]).includes(value);
}

export function readMode(): DataMode {
  const fromUrl = new URLSearchParams(window.location.search).get(PARAM);
  if (isMode(fromUrl)) {
    sessionStorage.setItem(STORAGE_KEY, fromUrl);
    return fromUrl;
  }
  const stored = sessionStorage.getItem(STORAGE_KEY);
  return isMode(stored) ? stored : "demo";
}

export function writeMode(mode: DataMode): void {
  sessionStorage.setItem(STORAGE_KEY, mode);
  const url = new URL(window.location.href);
  if (mode === "demo") url.searchParams.delete(PARAM);
  else url.searchParams.set(PARAM, mode);
  window.history.replaceState(window.history.state, "", url);
}
