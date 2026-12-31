export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 100;

export function searchText(value: string): string {
  return value.trim().slice(0, SEARCH_MAX_LENGTH).trim();
}
