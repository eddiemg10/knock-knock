import { expect, test } from 'vitest';
import * as bowl from '../src/puzzles/bowl';
import * as cups from '../src/puzzles/cups';
import * as guests from '../src/puzzles/guests';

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

test('bowl: the snapshots chain into exactly one order, and never without all three', () => {
  for (const seed of SEEDS) {
    const { order, snapshots } = bowl.variantFor(seed);
    // The first is the one whose bottom is nobody's top.
    let next = snapshots.find((s) => !snapshots.some((t) => t !== s && t[2] === s[0]))!;
    const chain = [...next];
    while ((next = snapshots.find((s) => s[0] === chain[chain.length - 1])!)) chain.push(...next.slice(1));
    expect(chain).toEqual(order);
    expect(snapshots.filter((s) => s.includes(order[2]!))).toHaveLength(2);
  }
  let s = bowl.initial(bowl.variantFor(3));
  const right = s.puzzle.order;
  expect(bowl.mix(s)).toBe(s);
  for (const what of [...right].reverse()) s = bowl.add(s, what);
  s = bowl.mix(s);
  expect([s.solved, s.tries, s.bowl.length]).toEqual([false, 1, 7]);
  s = bowl.tipOut(s);
  for (const what of right) s = bowl.add(bowl.add(s, what), what);
  expect(bowl.mix(s).solved).toBe(true);
});

test('guests: two are missing, every jar is different and has a near twin', () => {
  for (const seed of SEEDS) {
    const { jars, seats, missing } = guests.variantFor(seed);
    expect([jars.length, seats.length, missing.length, seats.filter((n) => n === null).length]).toEqual([12, 12, 2, 2]);
    expect([...seats.filter((n) => n !== null), ...missing].sort((a, b) => a - b)).toEqual(jars.map((_, i) => i));
    jars.forEach((jar, i) => {
      const gaps = jars.filter((_, j) => j !== i).map((other) => guests.apart(jar, other));
      expect(Math.min(...gaps)).toBe(1);
    });
  }
  const s = guests.initial(guests.variantFor(5));
  const [a, b] = s.puzzle.missing as [number, number];
  const present = s.puzzle.seats.find((n) => n !== null)!;
  expect(guests.pinch(s, b, a).solved).toBe(true);
  expect(guests.pinch(s, a, present)).toMatchObject({ solved: false, tries: 1 });
  expect(guests.pinch(s, a, a)).toBe(s);
  expect(guests.pinch(s, a, 12)).toBe(s);
});
