// Public shell entry of the time-tracking feature: the ONLY module of this feature the app shell
// (eager code) may import. Kept apart from index.ts on purpose: the bundler hoists every module
// reachable from an entry-imported barrel into the initial bundle, so importing index.ts from the
// shell would pull the task-page slot (and anything added to index.ts later) into the entry.
export { ShellTimer, TimerBar } from "@/features/time-tracking/components/shell-timer-slots";
