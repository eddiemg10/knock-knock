import * as opening from '../puzzles/opening';
import { HINTS, topicOf } from './hint-lines';
import { otherRole, type GameState, type HintState, type HintTopic, type PuzzleId, type Role } from './types';

/**
 * Hints, the same for every puzzle: when a line unlocks, who has to agree, and
 * what is put away when the pair moves on. The lines are in hint-lines.ts.
 */
export { HINTS };

/** A minute, unless a test asks for shorter ones. */
const MINUTE_MS = Number(import.meta.env.VITE_HINT_MINUTE_MS ?? 60_000);
/** After moving on inside one puzzle, the next line is never closer than this. */
const SOON = 1.5;

/** Where the published game ends: 'ending' is the candles, 'oven' stops when the cake goes in. */
export const ENDS_AFTER: 'oven' | 'ending' = 'ending';
export const finished = ({ oven: { baking }, ending }: Pick<GameState, 'oven' | 'ending'>, after: 'oven' | 'ending' = ENDS_AFTER): boolean =>
  after === 'oven' ? baking : ending.won;

/** The puzzle both players are on, or null between puzzles. */
export function currentPuzzle(state: GameState): PuzzleId | null {
  if (!opening.canTalk(state.opening)) return 'opening';
  if (!state.opening.panelOpen) return 'swap';
  if (!state.breakers.solved) return 'breakers';
  if (!state.card.revealed) return 'heat';
  if (!state.photos.open) return 'photos';
  if (!state.cups.solved) return 'cups';
  if (!state.mixing.solved) return 'mixing';
  if (!state.fellows.solved) return 'fellows';
  if (!state.oven.baking) return 'oven';
  if (!state.sugar.solved) return 'sugar';
  return state.ending.won ? null : 'candles';
}

const none = (topic: HintTopic | null, since: number | null): HintState => ({
  topic,
  since,
  unlocked: 0,
  asking: { kitchen: false, living: false },
  declined: null,
  given: { kitchen: [], living: [] },
});
export const initial = (): HintState => none(null, null);

const puzzleOf = (topic: HintTopic | null) => topic?.split('/')[0];

/**
 * Call after every change: a new topic puts the old hints away and starts its
 * own clock. Inside one puzzle the time already spent counts, or getting
 * somewhere would mean waiting longer.
 */
export function follow(state: GameState, now: number): GameState {
  const { topic: was, since } = state.hints;
  const topic = topicOf(state);
  if (topic === was) return state;
  if (!topic) return { ...state, hints: none(null, null) };
  const spent = since !== null && puzzleOf(topic) === puzzleOf(was) ? now - since : 0;
  const most = Math.max(0, HINTS[topic].lines[0]!.afterMinutes - SOON) * MINUTE_MS;
  return { ...state, hints: none(topic, now - Math.min(spent, most)) };
}

export function nextDue({ hints }: GameState): number | null {
  const line = hints.topic && HINTS[hints.topic].lines[hints.unlocked];
  return line && hints.since !== null ? hints.since + line.afterMinutes * MINUTE_MS : null;
}

export function tick(state: GameState, now: number): GameState {
  let next = state;
  for (let due = nextDue(next); due !== null && now >= due; due = nextDue(next))
    next = { ...next, hints: { ...next.hints, unlocked: next.hints.unlocked + 1 } };
  return next;
}

/** An unlocked line this player has not been given yet. */
export const canAsk = ({ hints }: Pick<GameState, 'hints'>, role: Role): boolean => hints.given[role].length < hints.unlocked;

/** Say yes to the next line. */
export function ask(state: GameState, role: Role): GameState {
  const { hints } = state;
  if (!hints.topic || hints.asking[role] || !canAsk(state, role)) return state;
  const { together, lines } = HINTS[hints.topic];
  const give = (roles: Role[]): GameState => {
    const given = { ...hints.given };
    for (const r of roles) given[r] = [...given[r], lines[given[r].length]!.text];
    return { ...state, hints: { ...hints, given, asking: { kitchen: false, living: false }, declined: null } };
  };
  if (!together) return give([role]);
  const asking = { ...hints.asking, [role]: true };
  return asking.kitchen && asking.living ? give(['kitchen', 'living']) : { ...state, hints: { ...hints, asking, declined: null } };
}

/** Say no to the partner, or take back one's own request. */
export function decline(state: GameState, role: Role): GameState {
  const { asking } = state.hints;
  const other = otherRole(role);
  if (!asking[role] && !asking[other]) return state;
  return { ...state, hints: { ...state.hints, asking: { kitchen: false, living: false }, declined: asking[other] ? role : null } };
}
