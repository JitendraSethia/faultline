/**
 * A tiny seeded pseudo-random generator (mulberry32).
 *
 * The seed script must be *deterministic*: re-running it has to produce byte
 * identical data, otherwise the screenshots in the README, the numbers in the
 * demo and the reviewer's own run would all disagree. Math.random() cannot
 * give us that, so every random-looking decision in the dataset comes from
 * here, seeded from a fixed string.
 */
export function createRng(seed: string) {
  // FNV-1a over the seed string gives us a well-mixed 32-bit starting state.
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  let state = hash >>> 0;

  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    /** Float in [0, 1). */
    next,
    /** Integer in [min, max] inclusive. */
    int(min: number, max: number) {
      return Math.floor(next() * (max - min + 1)) + min;
    },
    /** Float in [min, max), rounded to `decimals`. */
    float(min: number, max: number, decimals = 2) {
      const value = next() * (max - min) + min;
      const factor = 10 ** decimals;
      return Math.round(value * factor) / factor;
    },
    pick<T>(items: readonly T[]): T {
      return items[Math.floor(next() * items.length)];
    },
    /** Fisher-Yates on a copy; the input array is left alone. */
    shuffle<T>(items: readonly T[]): T[] {
      const copy = [...items];
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    },
    /** `count` distinct items, or all of them if the pool is smaller. */
    sample<T>(items: readonly T[], count: number): T[] {
      return this.shuffle(items).slice(0, Math.min(count, items.length));
    },
    bool(probability = 0.5) {
      return next() < probability;
    },
  };
}

export type Rng = ReturnType<typeof createRng>;
