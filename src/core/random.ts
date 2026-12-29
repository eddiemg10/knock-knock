/**
 * Repeatable randomness: the same seed always gives the same game, in any
 * browser. Never use Math.random for anything that decides an answer.
 */
export type Random = () => number;

/** `use` keeps one puzzle's numbers independent of another's. Integer steps only (mulberry32). */
export function seeded(seed: number, use: string): Random {
  let a = seed >>> 0;
  for (const c of use) a = Math.imul(a ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

export function shuffled<T>(items: readonly T[], random: Random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export const newSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;
