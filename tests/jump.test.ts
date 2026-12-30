import { expect, test } from 'vitest';
import { finished } from '../src/core/hints';
import { STEPS, stateAt, stepOf } from '../src/core/jump';
import { initialState, reduce } from '../src/core/reduce';
import type { GameState, Intent, Role } from '../src/core/types';
import { answer as flames } from '../src/puzzles/card';
import * as cups from '../src/puzzles/cups';
import { linesOf, pack } from '../src/puzzles/icing';
import * as opening from '../src/puzzles/opening';
import * as photos from '../src/puzzles/photos';

const act = (state: GameState, role: Role, ...intents: Intent[]) => intents.reduce((s, intent) => reduce(s, role, intent, 0), state);

/** Plays the step `s` is at, the way two players would. */
function play(s: GameState): GameState {
  switch (stepOf(s)) {
    case 'opening':
      for (const role of ['kitchen', 'living'] as Role[])
        s = act(s, role, ...opening.answer(s.opening.puzzle, role).flatMap((n, index) => Array.from({ length: n }, (): Intent => ({ type: 'tin/turn', index }))), { type: 'tin/try' });
      return s;
    case 'swap':
      s = act(s, 'living', { type: 'item/slide', item: 'card' });
      return act(act(s, 'kitchen', { type: 'item/slide', item: 'key' }), 'living', { type: 'panel/unlock' });
    case 'breakers':
      for (let bits = 0; bits < 256; bits++) {
        const set = act(s, 'living', ...s.breakers.switches.flatMap((on, index): Intent[] => (on === Boolean((bits >> index) & 1) ? [] : [{ type: 'breaker/toggle', index }])), { type: 'breaker/lift-main' });
        const lit = act(set, 'kitchen', { type: 'stove/turn-knob' });
        if (lit.breakers.solved) return lit;
      }
      throw new Error('no switches light the stove');
    case 'heat':
      return act(s, 'kitchen', { type: 'card/place' }, ...flames(s.card.puzzle).map((flame): Intent => ({ type: 'stove/flame', flame })), { type: 'card/place' });
    case 'photos':
      return act(s, 'kitchen', ...photos.answer(s.photos.puzzle).flatMap((n, index) => Array.from({ length: n }, (): Intent => ({ type: 'cupboard/turn', index }))), { type: 'cupboard/try' });
    case 'cups': {
      const { holds, amounts } = s.cups.puzzle;
      s = act(act(s, 'kitchen', { type: 'item/slide', item: 'deskKey' }), 'living', { type: 'desk/unlock' });
      for (const into of cups.DRY) for (const cup of cups.PAIRS.find(([a, b]) => holds[a] + holds[b] === amounts[into])!) s = act(s, 'kitchen', { type: 'cups/scoop', into, cup });
      return act(s, 'kitchen', { type: 'cups/try' });
    }
    case 'mixing':
      return act(s, 'kitchen', ...s.mixing.puzzle.order.map((what): Intent => ({ type: 'bowl/put', what })), { type: 'bowl/mix' });
    case 'fellows':
      return act(s, 'kitchen', ...s.fellows.puzzle.missing.map((index): Intent => ({ type: 'jar/pick', index })), { type: 'jar/pinch' });
    case 'oven':
      s = act(s, 'living', { type: 'timer/set', minutes: s.oven.puzzle.minutes }, { type: 'oven/hold', on: true });
      return act(s, 'kitchen', { type: 'oven/turn', mark: s.oven.puzzle.mark }, { type: 'oven/hold', on: true });
    case 'icing':
      while (!s.icing.solved) {
        const { line, flower, puzzle } = s.icing;
        const { points, flowers } = linesOf(puzzle)[line]!;
        const trail = points.slice(0, flowers[flower + 1]! + 1).filter((_, i, all) => i % 3 === 0 || i === all.length - 1);
        s = act(s, 'living', { type: 'icing/reach', line, flower: flower + 1, trail: pack(trail) });
      }
      return s;
    case 'candles':
      s = act(s, 'kitchen', { type: 'item/slide', item: 'candles' });
      s = act(s, 'living', { type: 'candles/light' }, { type: 'item/slide', item: 'candles' }, { type: 'candles/blow', on: true });
      return act(s, 'kitchen', { type: 'candles/blow', on: true });
  }
}

/** Everything but the counting of tries and the hint clock, which a jump starts afresh. */
const place = (s: GameState) => JSON.parse(JSON.stringify({ ...s, hints: null }, (key, value) => (['tries', 'flames', 'surgeUntil', 'warning', 'trips'].includes(key) ? undefined : value)));

test('jumping to a step gives what two players would find there, and the rest can be played', () => {
  for (let seed = 0; seed < 100; seed++) {
    let played = initialState(seed);
    for (const { id } of STEPS) {
      const jumped = stateAt(seed, id);
      expect(stepOf(jumped), `seed ${seed}`).toBe(id);
      expect(place(jumped), `seed ${seed}, ${id}`).toEqual(place(played));
      played = play(jumped);
    }
    expect(finished(played)).toBe(true);
  }
});
