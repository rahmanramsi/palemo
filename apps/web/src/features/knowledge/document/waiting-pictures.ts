export type PicturesOutcome = "stored" | "failed" | "waiting";

export const LEAVE_WAIT_MS = 5000;
export const ACTION_WAIT_MS = 15_000;

export async function settledWithin(
  settled: Promise<boolean>,
  longest: number,
): Promise<PicturesOutcome> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<"waiting">((resolve) => {
    timer = setTimeout(() => resolve("waiting"), longest);
  });
  const outcome = settled.then((stored) => (stored ? "stored" : "failed"));
  try {
    return await Promise.race([outcome, tooLong]);
  } finally {
    clearTimeout(timer);
  }
}
