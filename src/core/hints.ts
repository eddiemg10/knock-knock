import * as breakers from '../puzzles/breakers';
import * as card from '../puzzles/card';
import * as opening from '../puzzles/opening';
import { otherRole, type GameState, type HintState, type PuzzleId, type Role } from './types';

/**
 * Hints, the same for every puzzle. A puzzle only declares its lines and how long
 * each stays locked. Lines are vague on purpose: where to look, never what to do.
 */
export interface PuzzleHints {
  /** Both players have to ask, and then both see the line. Otherwise each asks alone. */
  together: boolean;
  /** Minutes after the puzzle starts, in order. */
  lines: readonly { afterMinutes: number; text: string }[];
}

/** A minute, unless a test asks for shorter ones. */
const MINUTE_MS = Number(import.meta.env.VITE_HINT_MINUTE_MS ?? 60_000);

export const HINTS: Record<PuzzleId, PuzzleHints> = {
  // Before they can talk, neither could know that the other wants one.
  opening: { together: false, lines: opening.HINTS },
  swap: { together: true, lines: card.SWAP_HINTS },
  breakers: { together: true, lines: breakers.HINTS },
  heat: { together: true, lines: card.HEAT_HINTS },
};

/** The puzzle both players are on, or null between puzzles. */
export function currentPuzzle(state: GameState): PuzzleId | null {
  if (!opening.canTalk(state.opening)) return 'opening';
  if (!state.opening.panelOpen) return 'swap';
  if (!state.breakers.solved) return 'breakers';
  return state.card.revealed ? null : 'heat';
}

const none = (puzzle: PuzzleId | null, since: number | null): HintState => ({
  puzzle,
  since,
  unlocked: 0,
  asking: { kitchen: false, living: false },
  declined: null,
  given: { kitchen: [], living: [] },
});
export const initial = (): HintState => none(null, null);

/** Call after every change: a new puzzle starts its own clock and puts the old hints away. */
export function follow(state: GameState, now: number): GameState {
  const puzzle = currentPuzzle(state);
  return puzzle === state.hints.puzzle ? state : { ...state, hints: none(puzzle, puzzle && now) };
}

export function nextDue({ hints }: GameState): number | null {
  const line = hints.puzzle && HINTS[hints.puzzle].lines[hints.unlocked];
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
  if (!hints.puzzle || hints.asking[role] || !canAsk(state, role)) return state;
  const { together, lines } = HINTS[hints.puzzle];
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
