import type { DeviceId } from '../core/types';
import { WRITING } from './breakers';

/**
 * A different breaker puzzle for every seed, all about equally hard.
 * The rules a variant must meet are in design/breakers.md, section 10, and
 * tests/breaker-variants.test.ts checks them. Integers only, so two browsers
 * given the same seed always build the same puzzle.
 */
export interface BreakerVariant {
  readonly circuits: readonly { feeds: DeviceId | 'stove'; draw: number; burnt?: true }[];
  readonly stoveDraw: number;
  readonly green: number;
  readonly writing: Record<'stove' | 'fridge' | 'hood' | 'plate', readonly string[]>;
}

type Draws = Record<DeviceId, number>;
interface Numbers {
  draws: Draws;
  /** The two appliances the fridge note compares with the stove. */
  pair: readonly [DeviceId, DeviceId];
  stoveDraw: number;
  green: number;
  /** What has to be on besides the stove. */
  answer: readonly DeviceId[];
}

const DEVICES = ['fan', 'fridge', 'pendant', 'radio', 'kettle', 'toaster'] as const satisfies readonly DeviceId[];
const DRAW_MAX = 7;
const COMPARISONS = [
  { pair: ['kettle', 'toaster'], line: 'Toast AND tea at once is as much as the whole stove.' },
  { pair: ['kettle', 'radio'], line: 'Tea AND the radio at once is as much as the whole stove.' },
  { pair: ['toaster', 'radio'], line: 'Toast AND the radio at once is as much as the whole stove.' },
] as const satisfies readonly { pair: readonly [DeviceId, DeviceId]; line: string }[];

/** Every way to give the six appliances different draws from 1 to DRAW_MAX. */
function* allDraws(taken: number[] = []): Generator<Draws> {
  if (taken.length === DEVICES.length) {
    yield Object.fromEntries(DEVICES.map((id, i) => [id, taken[i]!])) as Draws;
    return;
  }
  for (let n = 1; n <= DRAW_MAX; n++) if (!taken.includes(n)) yield* allDraws([...taken, n]);
}

/** Every set of appliances that would bring the needle to green with the stove lit. */
function greenSets(draws: Draws, stoveDraw: number, green: number): DeviceId[][] {
  const sets: DeviceId[][] = [];
  for (let bits = 0; bits < 1 << DEVICES.length; bits++) {
    const on = DEVICES.filter((_, i) => bits & (1 << i));
    if (on.reduce((sum, id) => sum + draws[id], stoveDraw) === green) sets.push(on);
  }
  return sets;
}

function numbersFor(draws: Draws, pair: readonly [DeviceId, DeviceId]): Numbers | null {
  const { fan, pendant, kettle, toaster, radio } = draws;
  // Believable: a kettle pulls more than a toaster, and a toaster more than a radio.
  if (!(kettle > toaster && toaster > radio) || fan > 4) return null;
  const stoveDraw = draws[pair[0]] + draws[pair[1]];
  // The tempting wrong answer, fan and ceiling light, always lands in the green.
  const green = stoveDraw + fan + pendant;
  if (stoveDraw < 6 || green < 12 || green > 18) return null;
  // Everything on, as the game starts, must trip the main.
  if (DEVICES.reduce((sum, id) => sum + draws[id], 0) <= green) return null;
  const sets = greenSets(draws, stoveDraw, green);
  const legal = sets.filter((on) => on.includes('fan') && !on.includes('pendant'));
  const answer = legal[0];
  if (legal.length !== 1 || !answer) return null;
  // Three appliances, exactly one of them from the fridge note. So switching off just
  // what the notes mention never wins, and neither does leaving one thing out.
  if (answer.length !== 3 || answer.filter((id) => pair.includes(id)).length !== 1) return null;
  // One or two more wrong sets that only the fan rule stops.
  const noFan = sets.filter((on) => !on.includes('fan') && !on.includes('pendant')).length;
  if (noFan < 1 || noFan > 2 || sets.length > 5) return null;
  return { draws, pair, stoveDraw, green, answer };
}

let numbers: Numbers[] | undefined;
/** All number sets that pass. Worked out once, on first use. */
export const allNumbers = (): readonly Numbers[] =>
  (numbers ??= [...allDraws()].flatMap((draws) => COMPARISONS.flatMap(({ pair }) => numbersFor(draws, pair) ?? [])));

type Feed = DeviceId | 'stove';
/** Whether the switches are in an order that teaches well and gives nothing away. */
function goodOrder(order: readonly Feed[], answer: readonly DeviceId[]): boolean {
  // The first flip should be impossible to miss.
  if (order[0] !== 'kettle' && order[0] !== 'radio' && order[0] !== 'toaster') return false;
  const light = order.indexOf('pendant');
  if (light < 2 || light > 5) return false;
  if (order.some((feed, i) => feed === 'stove' && order[i + 1] === 'stove')) return false;
  // Flipping along the row, from either end, must not stumble on the answer.
  const row = order.filter((feed): feed is DeviceId => feed !== 'stove' && feed !== 'pendant');
  const isAnswer = (on: DeviceId[]) => on.every((id) => answer.includes(id));
  return !isAnswer(row.slice(0, 3)) && !isAnswer(row.slice(-3));
}

/** mulberry32: small, and the same in every browser. Returns whole numbers below `n`. */
function dice(seed: number): (n: number) => number {
  let a = seed >>> 0;
  return (n) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
}

/** Keeps this puzzle's dice apart from other puzzles using the same seed. */
const SALT = 0x62726b72;

export function variantFor(seed: number): BreakerVariant {
  const roll = dice(seed ^ SALT);
  const sets = allNumbers();
  const { draws, pair, stoveDraw, green, answer } = sets[roll(sets.length)]!;
  let order: Feed[];
  do {
    order = [...DEVICES, 'stove', 'stove'];
    for (let i = order.length - 1; i > 0; i--) {
      const j = roll(i + 1);
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
  } while (!goodOrder(order, answer));
  const line = COMPARISONS.find((c) => c.pair[0] === pair[0] && c.pair[1] === pair[1])!.line;
  return {
    circuits: order.map((feeds) =>
      feeds === 'stove' ? { feeds, draw: 0 } : { feeds, draw: draws[feeds], ...(feeds === 'pendant' ? { burnt: true as const } : {}) }),
    stoveDraw,
    green,
    writing: { ...WRITING, fridge: [line, WRITING.fridge[1]] },
  };
}
