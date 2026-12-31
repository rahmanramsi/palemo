const RADIUS = 6;
const LENGTH = 2 * Math.PI * RADIUS;

export function ProgressRing({ percent, label }: { percent: number; label: string }) {
  const share = Math.min(100, Math.max(0, percent)) / 100;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox="0 0 16 16"
      fill="none"
      strokeWidth="2.5"
      className="size-4 shrink-0 -rotate-90 text-mark"
    >
      <circle cx="8" cy="8" r={RADIUS} className="stroke-foreground/15" />
      {share > 0 ? (
        <circle
          cx="8"
          cy="8"
          r={RADIUS}
          stroke="currentColor"
          strokeDasharray={`${LENGTH * share} ${LENGTH}`}
        />
      ) : null}
    </svg>
  );
}
