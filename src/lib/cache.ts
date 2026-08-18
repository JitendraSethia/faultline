/**
 * A very small in-process, time-to-live memo.
 *
 * The dataset is reloaded by a script, not by the application, so every read in
 * this app is against data that only changes when someone runs `npm run seed`.
 * The free CognoDB tier is a burstable 0.5 vCPU instance, and the dashboard
 * alone issues five queries, two of which traverse the whole bill of materials.
 * Caching the results for a minute is the difference between a snappy demo and
 * one that visibly thinks every time a reviewer clicks back to the home page.
 *
 * Deliberately not a distributed cache. Each serverless container keeps its own
 * copy, entries expire on their own, and a stale read is at worst 60 seconds of
 * a dataset that changes once a day. Reaching for Redis here would be
 * infrastructure without a problem to solve.
 */

interface Entry {
  value: unknown;
  expiresAt: number;
}

const globalForCache = globalThis as unknown as { __faultlineCache?: Map<string, Entry> };
const store = (globalForCache.__faultlineCache ??= new Map<string, Entry>());

const DEFAULT_TTL_MS = 60_000;
/** Bounded so a pathological key space cannot grow the heap without limit. */
const MAX_ENTRIES = 200;

export async function cached<T>(key: string, ttlMs: number, produce: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = store.get(key);

  if (hit && hit.expiresAt > now) return hit.value as T;

  // Produce first, then store. If `produce` throws, nothing is cached, so a
  // transient database failure does not become a minute of cached errors.
  const value = await produce();

  if (store.size >= MAX_ENTRIES) {
    // Drop whatever is oldest by insertion order. Map preserves it, and at this
    // cache size an exact LRU would be more machinery than the problem needs.
    const oldest = store.keys().next();
    if (!oldest.done) store.delete(oldest.value);
  }

  store.set(key, { value, expiresAt: now + ttlMs });
  return value;
}

export const CACHE_TTL = {
  /** Lists that only change on a reseed. */
  directory: 5 * 60_000,
  /** Dashboard and risk register: expensive, and stable between reseeds. */
  analysis: DEFAULT_TTL_MS,
  /** Simulations: cheap enough to keep fresher. */
  simulation: 30_000,
} as const;

/** Used by the seed script's sibling tooling and by tests. */
export function clearCache() {
  store.clear();
}
