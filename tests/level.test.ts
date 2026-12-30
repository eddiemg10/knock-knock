import { expect, test } from 'vitest';
import { currentPuzzle, finished } from '../src/core/hints';
import { initialState, reduce, skippedState } from '../src/core/reduce';
import type { GameState, Intent, Role, Stain } from '../src/core/types';
import * as cups from '../src/puzzles/cups';
import * as fellows from '../src/puzzles/fellows';
import * as mixing from '../src/puzzles/mixing';
import * as opening from '../src/puzzles/opening';
import * as oven from '../src/puzzles/oven';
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

const permutations = <T>(list: readonly T[]): T[][] => (list.length < 2 ? [[...list]] : list.flatMap((x, i) => permutations([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [x, ...rest])));

test('mixing: neither room can do it alone, together there is one order, and every photo counts', () => {
  const orders = permutations(mixing.STAINS);
  for (const seed of SEEDS.slice(0, 150)) {
    const { order, under, photos: all } = mixing.variantFor(seed);
    const pages = orders.filter((o) => mixing.STAINS.every((page) => under[page].every((below) => o.indexOf(below) < o.indexOf(page))));
    const shows = (o: Stain[], stains: readonly Stain[]) => stains.every((s) => o.indexOf(s) < stains.length);
    const real = all.filter((photo) => !photo.carrot);
    expect(pages.length).toBeGreaterThanOrEqual(30);
    expect(orders.filter((o) => real.every((photo) => shows(o, photo.stains))).length).toBe(24);
    expect(pages.filter((o) => real.every((photo) => shows(o, photo.stains)))).toEqual([order]);
    for (const photo of real) expect(pages.filter((o) => shows(o, photo.stains)).length).toBeGreaterThan(1);
    expect(orders.filter((o) => all.every((photo) => shows(o, photo.stains)))).toEqual([]); // the carrot cake never fits
  }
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
    expect(act(s, K, { type: 'pages/try' })).toBe(s);
    const { holds, amounts } = s.cups.puzzle;
    for (const into of cups.DRY) for (const cup of cups.PAIRS.find(([a, b]) => holds[a] + holds[b] === amounts[into])!) s = act(s, K, { type: 'cups/scoop', into, cup });
    s = act(s, K, { type: 'cups/try' });
    expect(currentPuzzle(s)).toBe('mixing');
    s = act(s, K, ...s.mixing.puzzle.order.map((page, to): Intent => ({ type: 'pages/move', page, to })), { type: 'pages/try' });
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
    expect(currentPuzzle(s)).toBe(null);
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
  ] as unknown as [Role, Intent][];
  for (const [role, intent] of bad) expect(act(s, role, intent)).toBe(s);
});
