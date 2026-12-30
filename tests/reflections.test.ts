import { expect, it } from 'vitest';
import { initialState } from '../src/core/reduce';
import { lighting } from '../src/scene/reflections';

it('takes a new photograph of the room when something goes on or open, and not for hints or a scoop', () => {
  const s = initialState(1);
  const was = lighting(s);
  expect(lighting({ ...s, hints: { ...s.hints, shown: 3 } as never })).toBe(was);
  expect(lighting({ ...s, cups: { ...s.cups, bowls: { ...s.cups.bowls, flour: ['blue', 'gold'] } } })).toBe(was);
  expect(lighting({ ...s, breakers: { ...s.breakers, main: !s.breakers.main } })).not.toBe(was);
  expect(lighting({ ...s, photos: { ...s.photos, open: true } })).not.toBe(was);
  expect(lighting({ ...s, oven: { ...s.oven, baking: true } })).not.toBe(was);
});
