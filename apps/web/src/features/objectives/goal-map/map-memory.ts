import { readPreference, writePreference } from "@/app/preferences-storage";
import type { MapView } from "@/features/objectives/goal-map/layout";
import { LIST_SEARCH_PREFIX } from "@/shared/lib/list-memory-store";

const MINI_KEY = "palemo-goal-map-mini";

const viewKey = (place: string) => `${LIST_SEARCH_PREFIX}goal-map-view/${place}`;
const miniKey = (place: string) => `${LIST_SEARCH_PREFIX}goal-map-mini/${place}`;
const openKey = (place: string) => `${LIST_SEARCH_PREFIX}goal-map-open/${place}`;

function read(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    sessionStorage.setItem(key, value);
  } catch {}
}

export function rememberedMapView(place: string): MapView | null {
  const [x, y, zoom] = (read(viewKey(place)) ?? "").split(" ").map(Number);
  if (x === undefined || y === undefined || !zoom) return null;
  return [x, y, zoom].every(Number.isFinite) ? { x, y, zoom } : null;
}

export function rememberMapView(place: string, { x, y, zoom }: MapView) {
  write(viewKey(place), [Math.round(x), Math.round(y), zoom].join(" "));
}

export const rememberedBranches = (place: string) => read(openKey(place));
export const rememberBranches = (place: string, text: string) => write(openKey(place), text);

export const miniMapChosen = () => readPreference(MINI_KEY) !== null;

export function miniMapShown(place: string, fallback: boolean): boolean {
  const kept = readPreference(MINI_KEY) ?? read(miniKey(place));
  return kept === null ? fallback : kept === "shown";
}

export const startWithoutMiniMap = (place: string) => write(miniKey(place), "hidden");

export const rememberMiniMap = (shown: boolean) =>
  writePreference(MINI_KEY, shown ? "shown" : "hidden");
