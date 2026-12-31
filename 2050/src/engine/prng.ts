/**
 * Mulberry32 — simple, deterministic 32-bit PRNG.
 * Given the same seed + counter, produces the same sequence.
 * Returns { value: 0..1 exclusive, counter: next counter }.
 */
export function mulberry32(seed: number, counter: number): { value: number; counter: number } {
  let t = (seed + counter * 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, counter: counter + 1 };
}

/**
 * Draw a random integer in [0, max) using the PRNG.
 */
export function randomInt(
  seed: number,
  counter: number,
  max: number
): { value: number; counter: number } {
  const r = mulberry32(seed, counter);
  return { value: Math.floor(r.value * max), counter: r.counter };
}

/**
 * Fisher-Yates shuffle using deterministic PRNG.
 * Returns shuffled copy and the new counter.
 */
export function deterministicShuffle<T>(
  array: readonly T[],
  seed: number,
  counter: number
): { result: T[]; counter: number } {
  const arr = [...array];
  let c = counter;
  for (let i = arr.length - 1; i > 0; i--) {
    const r = randomInt(seed, c, i + 1);
    c = r.counter;
    [arr[i], arr[r.value]] = [arr[r.value], arr[i]];
  }
  return { result: arr, counter: c };
}
