let current: ReadonlySet<string> | null = null;

export const changedTasks = () => current;

export function refetchForTasks(ids: ReadonlySet<string>, refetch: () => void) {
  current = ids;
  try {
    refetch();
  } finally {
    current = null;
  }
}
