import { expect, test } from 'vitest';
import { currentPuzzle, finished } from '../src/core/hints';
import { initialState, reduce, skippedState } from '../src/core/reduce';
import { seeded } from '../src/core/random';
import type { GameState, Ingredient, Intent, Role } from '../src/core/types';
import * as cups from '../src/puzzles/cups';
import * as fellows from '../src/puzzles/fellows';
import * as mixing from '../src/puzzles/mixing';
import * as opening from '../src/puzzles/opening';
import * as oven from '../src/puzzles/oven';
import * as icing from '../src/puzzles/icing';
import * as photos from '../src/puzzles/photos';
import { answer as flames } from '../src/puzzles/card';

const SEEDS = Array.from({ length: 3000 }, (_, seed) => seed);
const K: Role = 'kitchen';
const L: Role = 'living';
const act = (state: GameState, role: Role, ...intents: Intent[]) => intents.reduce((s, intent) => reduce(s, role, intent, 0), state);

test('photos: every seed has one answer, and the child matters', () => {
  const heights = new Set<string>();
  for (const seed of SEEDS) {
    const p = photos.variantFor(seed);
    const id = (x: { child: string; reaches: string }) => `${x.child} ${x.reaches}`;
    expect(new Set(p.photos.map(id)).size).toBe(6);
    expect(new Set(p.marks.map((m) => m.year)).size).toBe(6);
    expect(new Set(p.photos.map((x) => x.cake)).size).toBe(6);
    expect(p.photos.map(id).sort()).toEqual(p.marks.map(id).sort());
    expect(new Set(photos.answer(p)).size).toBe(4);
    // Somebody asked about shares a height with the other child.
    expect(p.wheels.some((year) => {
      const mark = p.marks.find((m) => m.year === year)!;
      return p.marks.some((m) => m.child !== mark.child && m.reaches === mark.reaches);
    })).toBe(true);
    for (const child of ['girl', 'boy']) {
      const mine = p.marks.filter((m) => m.child === child).sort((a, b) => a.year - b.year).map((m) => ['snail', 'rabbit', 'fox', 'sheep', 'deer', 'bear', 'giraffe'].indexOf(m.reaches));
      expect(mine).toEqual([...mine].sort((a, b) => a - b));
    }
    heights.add(photos.answer(p).join(''));
  }
  expect(heights.size).toBeGreaterThan(200);
});

test('cups: the scales give every cup, and each amount is one pair of scoops', () => {
  const values = [2, 3, 4, 5, 6, 7];
  for (const seed of SEEDS.slice(0, 1000)) {
    const p = cups.variantFor(seed);
    const fits = values.flatMap((blue) => values.flatMap((striped) => values.flatMap((gold) => values.map((dotted) => ({ blue, striped, gold, dotted }))))).filter((holds) => {
      const worth = (heap: readonly (keyof typeof holds | 'rose')[]) => heap.reduce((sum, x) => sum + (x === 'rose' ? 1 : holds[x]), 0);
      return p.scales.every(({ left, right }) => worth(left) === worth(right));
    });
    expect(fits).toEqual([p.holds]);
    // One place to begin, and only one.
    expect(p.scales.filter(({ left, right }) => new Set([...left, ...right].filter((x) => x !== 'rose')).size === 1)).toHaveLength(1);
    for (const dry of cups.DRY) expect(cups.PAIRS.filter(([a, b]) => p.holds[a] + p.holds[b] === p.amounts[dry])).toHaveLength(1);
  }
});


test('mixing: the snapshots chain into exactly one order, and not without all three', () => {
  for (const seed of SEEDS) {
    const { order, snapshots } = mixing.variantFor(seed);
    const seen = snapshots.map(mixing.onTop);
    let next: readonly Ingredient[] | undefined = seen.find((s) => !seen.some((t) => t !== s && t[2] === s[0]))!;
    const chain = [...next];
    while ((next = seen.find((s) => s[0] === chain[chain.length - 1]))) chain.push(...next.slice(1));
    expect(chain).toEqual(order);
  }
  let s = mixing.initial(mixing.variantFor(3));
  const right = s.puzzle.order;
  expect(mixing.mix(s)).toBe(s);
  for (const what of [...right].reverse()) s = mixing.put(s, what);
  s = mixing.mix(s);
  expect([s.solved, s.tries, s.bowl.length]).toEqual([false, 1, 7]);
  s = mixing.put(s, right[5]!); // second from the bottom: it and all five above it come out
  expect(s.bowl).toEqual([right[6]]);
  s = mixing.put(s, right[6]!);
  for (const what of right) s = mixing.put(s, what);
  expect(mixing.mix(s).solved).toBe(true);
});

test('fellows: twelve different jars with near twins, ten guests, two missing', () => {
  for (const seed of SEEDS) {
    const { jars, seats, missing } = fellows.variantFor(seed);
    expect([jars.length, seats.length, missing.length]).toEqual([12, 12, 2]);
    expect([...seats.filter((i) => i !== null), ...missing].sort((a, b) => a - b)).toEqual(jars.map((_, i) => i));
    jars.forEach((jar, i) => expect(Math.min(...jars.filter((_, j) => j !== i).map((other) => fellows.apart(jar, other)))).toBe(1));
  }
});

test('oven: the guide and the drawings give one answer each', () => {
  for (const seed of SEEDS) {
    const p = oven.variantFor(seed);
    const names = p.guide.map((g) => g.programme);
    expect(new Set(names).size).toBe(6);
    const news = names.indexOf('news');
    const play = names.indexOf('play');
    expect(play).toBeGreaterThan(news + 1);
    expect(p.guide[play]!.at - p.guide[news + 1]!.at).toBe(p.minutes);
    p.guide.forEach((g, i) => i && expect(g.at).toBeGreaterThan(p.guide[i - 1]!.at));
    const [a, b, c] = [...p.dishes].sort((x, y) => x.mark - y.mark) as [typeof p.dishes[0], typeof p.dishes[0], typeof p.dishes[0]];
    const step = (b!.minutes - a!.minutes) / (b!.mark - a!.mark);
    expect((c!.minutes - b!.minutes) / (c!.mark - b!.mark)).toBe(step);
    expect(a!.minutes + (p.mark - a!.mark) * step).toBe(p.minutes);
    expect(p.minutes / step).not.toBe(p.mark); // counting marks from nothing is wrong
    expect(p.dishes.some((d) => d.mark === p.mark)).toBe(false);
  }
});

test('the whole level can be played from the tins to the candles, for many seeds', () => {
  for (const seed of SEEDS.slice(0, 200)) {
    let s = initialState(seed);
    s = { ...s, opening: { ...opening.solved(s.opening.puzzle), panelOpen: false } };
    s = act(s, L, { type: 'item/slide', item: 'card' });
    s = act(s, K, { type: 'item/slide', item: 'key' }, { type: 'card/place' });
    s = act(s, L, { type: 'panel/unlock' });
    expect(currentPuzzle(s)).toBe('breakers');
    s = { ...s, breakers: { ...s.breakers, solved: true } }; // has its own tests
    s = act(s, K, ...flames(s.card.puzzle).map((flame): Intent => ({ type: 'stove/flame', flame })));
    expect(currentPuzzle(s)).toBe('photos');
    expect(act(s, K, { type: 'item/slide', item: 'deskKey' })).toBe(s);
    s = act(s, K, ...photos.answer(s.photos.puzzle).flatMap((n, index) => Array.from({ length: n }, (): Intent => ({ type: 'cupboard/turn', index }))), { type: 'cupboard/try' }, { type: 'item/slide', item: 'deskKey' });
    s = act(s, L, { type: 'desk/unlock' });
    expect(s.photos).toMatchObject({ open: true, desk: true });
    expect(currentPuzzle(s)).toBe('cups');
    expect(act(s, K, { type: 'bowl/mix' })).toBe(s);
    const { holds, amounts } = s.cups.puzzle;
    for (const into of cups.DRY) for (const cup of cups.PAIRS.find(([a, b]) => holds[a] + holds[b] === amounts[into])!) s = act(s, K, { type: 'cups/scoop', into, cup });
    s = act(s, K, { type: 'cups/try' });
    expect(currentPuzzle(s)).toBe('mixing');
    s = act(s, K, ...s.mixing.puzzle.order.map((what): Intent => ({ type: 'bowl/put', what })), { type: 'bowl/mix' });
    expect(currentPuzzle(s)).toBe('fellows');
    const [gone, absent] = s.fellows.puzzle.missing as [number, number];
    const guest = s.fellows.puzzle.seats.find((i) => i !== null)!;
    expect(act(s, K, { type: 'jar/pinch' })).toBe(s);
    s = act(s, K, { type: 'jar/pick', index: gone }, { type: 'jar/pick', index: guest }, { type: 'jar/pinch' });
    expect(s.fellows).toMatchObject({ picked: [], tries: 1, solved: false });
    s = act(s, K, { type: 'jar/pick', index: guest }, { type: 'jar/pick', index: gone }, { type: 'jar/pick', index: absent });
    expect(s.fellows.picked).toEqual([gone, absent]);
    s = act(s, K, { type: 'jar/pinch' });
    expect(currentPuzzle(s)).toBe('oven');
    expect(finished(s, 'oven')).toBe(false);
    s = act(s, L, { type: 'timer/set', minutes: s.oven.puzzle.minutes }, { type: 'oven/hold', on: true });
    s = act(s, K, { type: 'oven/turn', mark: (s.oven.puzzle.mark % 12) + 1 }, { type: 'oven/hold', on: true });
    expect(s.oven).toMatchObject({ baking: false, tries: 1, holding: { kitchen: false, living: false } });
    s = act(s, K, { type: 'oven/turn', mark: s.oven.puzzle.mark }, { type: 'oven/hold', on: true });
    s = act(s, L, { type: 'oven/hold', on: true });
    expect(s.oven.baking).toBe(true);
    expect([finished(s, 'oven'), finished(s, 'ending')]).toEqual([true, false]);
    expect(currentPuzzle(s)).toBe('icing');
    expect(act(s, K, { type: 'item/slide', item: 'candles' })).toBe(s); // the cake isn't ready for them
    s = act(s, L, { type: 'icing/slip' });
    expect(s.icing).toMatchObject({ slips: 1, line: 0, flower: 0 });
    while (!s.icing.solved) {
      const { line, flower } = s.icing;
      const { points, flowers } = icing.linesOf(s.icing.puzzle)[line]!;
      const trail = icing.pack([points[0]!, points[flowers[flower + 1]!]!]);
      expect(act(s, K, { type: 'icing/reach', line, flower: flower + 1, trail })).toBe(s);
      s = act(s, L, { type: 'icing/reach', line, flower: flower + 1, trail });
      expect([s.icing.line, s.icing.flower]).not.toEqual([line, flower]);
    }
    expect(s.icing.done).toHaveLength(3);
    expect(currentPuzzle(s)).toBe('candles');
    s = act(s, K, { type: 'item/slide', item: 'candles' });
    s = act(s, L, { type: 'candles/light' }, { type: 'candles/blow', on: true }); // not back on the cake yet
    expect(s.ending).toMatchObject({ lit: true, blowing: { living: false } });
    s = act(s, L, { type: 'item/slide', item: 'candles' }, { type: 'candles/blow', on: true });
    expect(s.ending.won).toBe(false);
    // Letting go works even after the candles have left the cake.
    s = act(s, K, { type: 'item/slide', item: 'candles' });
    s = act(s, L, { type: 'candles/blow', on: false }, { type: 'item/slide', item: 'candles' });
    expect(s.ending.blowing).toEqual({ kitchen: false, living: false });
    s = act(s, L, { type: 'candles/blow', on: true });
    s = act(s, K, { type: 'candles/blow', on: true });
    expect(s.ending.won).toBe(true);
  }
});

const EVERY = icing.DRAWINGS.flatMap((picture) => [true, false].map((flip) => ({ picture, flip })));
const WAYS = Array.from({ length: 8 }, (_, i): icing.Point => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);
const DT = 1 / 60;

/** Plays one picture. `steer` says which way to pull, from what the kitchen can see. */
function ice(puzzle: ReturnType<typeof icing.variantFor>, steer: (arm: icing.Arm, line: icing.Line, now: number) => icing.Point | null, limit: number) {
  let s = icing.initial(puzzle);
  let arm = icing.armAt(s);
  let now = 0;
  for (; now < limit && !s.solved; now += DT) {
    const line = icing.linesOf(puzzle)[s.line]!;
    const did = icing.move(arm, line, steer(arm, line, now), DT);
    if (did === 'slip') s = icing.slip(s);
    if (did === 'flower' || did === 'end') {
      const next = icing.reach(s, s.line, arm.flower, icing.pack(arm.trail));
      expect(next).not.toBe(s);
      s = next;
      if (did === 'end') arm = icing.armAt(s, arm);
    }
  }
  return { s, now };
}

/** Says one of eight directions, or stop at a flower. The other hears it `late` seconds after. */
function voice(late: number) {
  const said: { at: number; way: number | null }[] = [];
  let way: number | null = null;
  let last: number | null = null;
  let rest = 0;
  let halted = -1;
  return (arm: icing.Arm, { points, flowers }: icing.Line, now: number) => {
    const tell = (next: number | null) => {
      if (next !== last) said.push({ at: now + late, way: (last = next) });
    };
    const next = flowers.find((f) => f > arm.along + 2) ?? points.length - 1;
    if (arm.swing) {
      tell(null);
      rest = now + 0.5;
      halted = -1;
    } else if (now >= rest) {
      if (next - arm.along < 10 + late * 14 && halted !== next && next !== points.length - 1) {
        halted = next;
        tell(null);
        rest = now + late + 0.6;
      } else {
        const to = points[Math.min(points.length - 1, Math.max(halted, arm.along) + 14)]!;
        tell((Math.round(Math.atan2(to[1] - arm.y, to[0] - arm.x) / (Math.PI / 4)) + 8) % 8);
      }
    }
    while (said[0] && said[0].at <= now) way = said.shift()!.way;
    return way === null ? null : WAYS[way]!;
  };
}

test.each(EVERY)('icing: $picture (flipped: $flip) can be steered by voice, half a second late', (puzzle) => {
  const { s, now } = ice(puzzle, voice(0.5), 400);
  expect(s.solved).toBe(true);
  expect(s.slips).toBeLessThan(6);
  expect(now).toBeLessThan(150);
  for (const { points, flowers } of icing.linesOf(puzzle)) {
    expect(flowers.length).toBeGreaterThan(1);
    for (const [x, y] of points) expect(Math.hypot(x, y)).toBeLessThan(0.95);
    flowers.forEach((f, i) => i && expect(f - flowers[i - 1]!).toBeGreaterThan(14));
  }
});

test('icing: pulling any way without being told gets nowhere quickly, and every picture comes up', () => {
  for (const puzzle of EVERY.filter(({ flip }) => flip)) {
    const random = seeded(3, puzzle.picture);
    let way = 0;
    let until = 0;
    const { s } = ice(puzzle, (_, __, now) => {
      if (now >= until) [way, until] = [Math.floor(random() * 8), now + 0.6];
      return WAYS[way]!;
    }, 180);
    expect(s.solved).toBe(false);
    expect(s.slips).toBeGreaterThan(20);
  }
  expect(new Set(SEEDS.slice(0, 200).map((seed) => JSON.stringify(icing.variantFor(seed)))).size).toBe(16);
});

test('nonsense from the other browser changes nothing', () => {
  const base = skippedState(1);
  const s: GameState = { ...base, card: { ...base.card, revealed: true }, photos: { ...base.photos, open: true }, cups: { ...base.cups, solved: true }, mixing: { ...base.mixing, solved: true }, fellows: { ...base.fellows, solved: false } };
  const bad = [
    [K, { type: 'cups/scoop', into: '__proto__', cup: 'blue' }],
    [K, { type: 'cupboard/turn', index: 9 }],
    [K, { type: 'jar/pick', index: 12 }],
    [L, { type: 'jar/pick', index: 0 }],
    [K, { type: 'jar/pinch' }], // nothing taken down yet
    [L, { type: 'timer/set', minutes: 5 }],
    [L, { type: 'icing/reach', line: 0, flower: 1, trail: '0000' }], // nothing is baking yet
  ] as unknown as [Role, Intent][];
  for (const [role, intent] of bad) expect(act(s, role, intent)).toBe(s);
});

test('cups: a wrong mix keeps the scoops, and they come out one at a time, last in first out', () => {
  let s = cups.initial({ ...cups.variantFor(1), holds: { blue: 2, striped: 4, gold: 6, dotted: 7 }, amounts: { flour: 8, sugar: 4, milk: 13 } });
  for (const [into, cup] of [['flour', 'blue'], ['flour', 'dotted'], ['sugar', 'striped'], ['milk', 'gold'], ['milk', 'dotted']] as const) s = cups.scoop(s, into, cup);
  s = cups.tryAmounts(s);
  expect([s.solved, s.tries]).toEqual([false, 1]);
  expect(s.bowls).toEqual({ flour: ['blue', 'dotted'], sugar: ['striped'], milk: ['gold', 'dotted'] });
  s = cups.takeBack(s, 'flour');
  expect(s.bowls).toEqual({ flour: ['blue'], sugar: ['striped'], milk: ['gold', 'dotted'] });
  s = cups.tryAmounts(cups.scoop(s, 'flour', 'gold'));
  expect(s.solved).toBe(true);
  expect(cups.takeBack(s, 'milk')).toBe(s);
  expect(cups.takeBack(cups.initial(s.puzzle), 'milk').bowls.milk).toEqual([]);
});
