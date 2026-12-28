export const stripAnsi = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, "");

const maxErrorSummaryChars = 400;

export function summarizeError(raw: string): string {
  const lines = stripAnsi(raw).split("\n").map((l) => l.trim()).filter(Boolean);
  const keep = [lines[0] ?? "", ...lines.slice(1).filter((l) => /^(Locator|Expected|Received|Timeout|Call log)\b/.test(l) && !/^Call log/.test(l))];
  return keep.join(" · ").slice(0, maxErrorSummaryChars);
}

