import { isApiError, isUnauthenticatedError } from "@/api/client";

const TRY_LATER_STATUSES: readonly number[] = [408, 429];

export function mayHaveArrived(error: unknown): boolean {
  return !isApiError(error) || error.status === 0 || error.status >= 500;
}

export function isWorthRetrying(error: unknown): boolean {
  return (
    mayHaveArrived(error) ||
    isUnauthenticatedError(error) ||
    (isApiError(error) && TRY_LATER_STATUSES.includes(error.status))
  );
}

async function contentSum(content: unknown): Promise<string | null> {
  try {
    const bytes = new TextEncoder().encode(JSON.stringify(content));
    const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return Array.from(sum, (byte) => byte.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

export function createUnansweredSaves(sumOf: typeof contentSum = contentSum) {
  let sums: Promise<string | null>[] = [];
  return {
    add: (content: unknown) => void sums.push(sumOf(content)),
    clear: () => {
      sums = [];
    },
    includes: async (sum: string) => sum !== "" && (await Promise.all(sums)).includes(sum),
  };
}
