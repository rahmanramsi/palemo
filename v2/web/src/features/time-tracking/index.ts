// Public API of the time-tracking feature (PLAN §5) for other features. Exports are tiny static
// slots that lazy-load their implementation. The app shell imports `@/features/time-tracking/shell`
// instead (see shell.ts: keeps this barrel out of the initial bundle).
export { TaskTimerControl } from "@/features/time-tracking/components/task-timer-slot";
