import { seeded, shuffled } from '../core/random';
import type { SugarPuzzle, SugarSheet, SugarState } from '../core/types';

/**
 * The sugar on top. While the cake bakes, the living room lays four
 * sheets of sugar on a cake board; the kitchen has Grandma's picture of how it
 * should look from above, and a slice that shows which colour lies under which.
 * Each sheet has a shape cut out of it, and the sheets below show through.
 */

/** Drawn round the middle, 100 to the edge. `hole` is what is cut out. */
export const SHEETS: readonly { name: string; colour: string; cut: string; hole: string }[] = [
  { name: 'raspberry', colour: '#cf3560', cut: 'leaf', hole: 'M4 78C-58 40 -60 -30 6 -84 62 -30 60 40 4 78zM58 -52a12 12 0 1 0 24 0a12 12 0 1 0 -24 0z' },
  { name: 'pistachio', colour: '#93b552', cut: 'butterfly', hole: 'M0 -8C-20 -70 -84 -66 -80 -26 -78 -4 -48 4 -26 6 -62 14 -62 62 -34 64 -14 64 -4 36 0 16 4 36 14 64 34 64 62 62 62 14 26 6 48 4 78 -4 80 -26 84 -66 20 -70 0 -8z' },
  { name: 'blueberry', colour: '#435cb5', cut: 'apple', hole: 'M0 -30C-18 -48 -70 -40 -66 8 -62 52 -26 76 0 62 26 76 62 52 66 8 70 -40 18 -48 0 -30zM2 -40C0 -66 16 -80 36 -80 36 -58 22 -44 2 -40z' },
  { name: 'caramel', colour: '#dc9c3f', cut: 'flower', hole: 'M-33.00013223538372 -43.99999999975714a23 23 0 1 0 46 0a23 23 0 1 0 -46 0zM1.2375814011518145 -19.12600646231627a23 23 0 1 0 46 0a23 23 0 1 0 -46 0zM-11.837465200966466 21.122965523443774a23 23 0 1 0 46 0a23 23 0 1 0 -46 0zM-54.156923762486684 21.12704202126138a23 23 0 1 0 46 0a23 23 0 1 0 -46 0zM-67.23972423085273 -19.119410262921164a23 23 0 1 0 46 0a23 23 0 1 0 -46 0zM-46 -8a36 36 0 1 0 72 0a36 36 0 1 0 -72 0zM51 56a13 13 0 1 0 26 0a13 13 0 1 0 -26 0z' },
];
/** The same holes as 33 by 33 dots, six apart, so that the rules can look at them without a screen. */
const DOTS = [
  '0000000000000000000010000000180000001e0000001f8000001fe070000ff878000ffc3c000fff0c0007ff800007ffc00003fff00001fff80000fffc0000fffe00007fff00003fff80001fffc00007ffe00003fff00001fff800007ff800003ffc00000ffc000007fc000001fe0000007e0000000e0000000000000000000000000000000000000',
  '0000000000000000000000000000000000000000000000000000000000070001c00ff007f807fc07fc07ff07ff03ffc7ff81ffe3ffc07ffbffc03ffdffe00fffffe001ffffc00007fc00000fff80000fefe0000ff7f80007fbfc0003fdfe0003fc7f8000fe3f80007e0fc0001e03c0000000000000000000000000000000000000000000000000000',
  '00000000000000000000000000000180000001c0000001e0000001f0000000f0000000700000002000000f8f80001ffff0001ffffc001fffff000fffff8007ffffc007fffff003fffff800fffff8007ffffc003ffffe001fffff0007ffff0003ffff8000ffff80003fff80000fff80000000000000000000000000000000000000000000000000000',
  '00000000000000000000000000000000000000000000180000003f0000003f8000001fe000002ff400007fff80007fffe0007ffff0003ffff8001ffffc0007fffe0001fffe00007ffc00003fff00001fff80000fffc00007ffe00003f7e0000070e000000000780000003c0000001e000000070000000000000000000000000000000000000000000',
].map((hex) => [...hex].flatMap((digit) => [8, 4, 2, 1].map((bit) => (parseInt(digit, 16) & bit) !== 0)));
const N = 33;
/** What shows at each dot, seen from above: a sheet's number, or -1 for the board. */
export function seen(stack: readonly SugarSheet[]): number[] {
  const out: number[] = [];
  for (let row = 0; row < N; row++)
    for (let col = 0; col < N; col++) {
      const [x, y] = [col - 16, row - 16];
      if (x * x + y * y >= 261) continue;
      let top = -1;
      for (const { sheet, turn } of stack) {
        let [a, b] = [x, y];
        for (let i = 0; i < turn; i++) [a, b] = [b, -a];
        if (!DOTS[sheet]![(b + 16) * N + a + 16]) top = sheet;
      }
      out.push(top);
    }
  return out;
}
/** Two that nobody could tell apart by eye count as the same. */
const SAME = 0.012;
export function alike(a: readonly SugarSheet[], b: readonly SugarSheet[]): boolean {
  const [one, two] = [seen(a), seen(b)];
  return one.filter((top, i) => top !== two[i]).length <= one.length * SAME;
}

export function variantFor(seed: number): SugarPuzzle {
  const random = seeded(seed, 'sugar');
  const turn = () => Math.floor(random() * 4);
  const all = SHEETS.map((_, i) => i);
  let goal: SugarSheet[];
  // Some of every sheet has to show.
  do goal = shuffled(all, random).map((sheet) => ({ sheet, turn: turn() }));
  while (all.some((sheet) => { const tops = seen(goal); return tops.filter((top) => top === sheet).length < tops.length * 0.04; }));
  return { goal, start: all.map(turn) };
}

export const initial = (puzzle: SugarPuzzle): SugarState => ({ puzzle, turns: [...puzzle.start], stack: [], sent: null, tries: 0, solved: false });
const known = (sheet: number) => Number.isInteger(sheet) && SHEETS[sheet] !== undefined;

/** A quarter turn to the right, on its paper. */
export function turn(state: SugarState, sheet: number): SugarState {
  if (state.solved || !known(sheet) || state.stack.includes(sheet)) return state;
  return { ...state, turns: state.turns.map((t, i) => (i === sheet ? (t + 1) % 4 : t)) };
}
export function lay(state: SugarState, sheet: number): SugarState {
  if (state.solved || !known(sheet) || state.stack.includes(sheet)) return state;
  return { ...state, stack: [...state.stack, sheet] };
}
/** The top one, back to its paper. */
export const lift = (state: SugarState): SugarState => (state.solved || !state.stack.length ? state : { ...state, stack: state.stack.slice(0, -1) });
export const laid = ({ stack, turns }: SugarState): SugarSheet[] => stack.map((sheet) => ({ sheet, turn: turns[sheet]! }));
/** A paper copy of the board goes under the door. The kitchen sees it beside the picture. */
export function send(state: SugarState): SugarState {
  if (state.solved || state.stack.length < SHEETS.length) return state;
  const sent = laid(state);
  return { ...state, sent, tries: state.tries + 1, solved: alike(sent, state.puzzle.goal) };
}
