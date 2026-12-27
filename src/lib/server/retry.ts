/**
 * Optimistic-concurrency retry, kept pure so it can be unit-tested without
 * Supabase: load a versioned document, mutate it, save only if the version
 * is unchanged; on conflict, reload and re-run the mutation on fresh state.
 */
export interface Versioned<T> {
  data: T;
  version: number;
}

export async function runWithRetry<T, R>(
  load: () => Promise<Versioned<T>>,
  save: (data: T, expectedVersion: number) => Promise<boolean>,
  mutate: (data: T) => Promise<{ result: R; dirty: boolean; data: T }>,
  attempts = 5
): Promise<R> {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const { data, version } = await load();
    const { result, dirty, data: next } = await mutate(data);
    if (!dirty) return result;
    if (await save(next, version)) return result;
    // Someone else saved first; loop reloads and re-runs on their state.
  }
  throw new Error("The data changed while saving. Please try again.");
}
