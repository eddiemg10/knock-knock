import { expect, test } from 'vitest';
import * as cups from '../src/puzzles/cups';

const SEEDS = Array.from({ length: 1000 }, (_, i) => i + 1);

test('cups: every amount can also be reached in other ways, and all of them count', () => {
  for (const seed of SEEDS) {
    const puzzle = cups.variantFor(seed);
    const smallest = Math.min(...Object.values(puzzle.holds));
    for (const dry of cups.DRY) expect(Math.ceil(puzzle.amounts[dry] / smallest)).toBeLessThanOrEqual(cups.MAX_SCOOPS);
  }
  const puzzle = { ...cups.variantFor(1), holds: { blue: 2, striped: 4, gold: 6, dotted: 7 }, amounts: { flour: 8, sugar: 4, milk: 13 } };
  const fill = (flour: cups.Scoops, sugar: cups.Scoops, milk: cups.Scoops) =>
    ([['flour', flour], ['sugar', sugar], ['milk', milk]] as const).reduce((s, [into, list]) => list.reduce((t, cup) => cups.scoop(t, into, cup), s), cups.initial(puzzle));
  expect(cups.tryAmounts(fill(['blue', 'gold'], ['striped'], ['gold', 'dotted'])).solved).toBe(true);
  expect(cups.tryAmounts(fill(['blue', 'blue', 'blue', 'blue'], ['blue', 'blue'], ['dotted', 'striped', 'blue'])).solved).toBe(true);
  expect(cups.tryAmounts(fill(['blue'], ['striped'], ['gold', 'dotted'])).solved).toBe(false);
  expect(cups.tryAmounts(fill(['blue', 'gold'], [], ['gold', 'dotted'])).tries).toBe(0);
});
