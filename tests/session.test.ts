import { expect, test } from 'vitest';
import { guestSession, hostSession, newHostSave, type HostSave, type SessionEvents, type Status } from '../src/core/session';
import type { GameState } from '../src/core/types';
import { loopbackPair } from '../src/net/transport';

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

function recorder() {
  const seen = { states: [] as GameState[], initial: [] as boolean[], status: [] as Status[], save: null as HostSave | null };
  const events: SessionEvents = {
    onState: (state, initial) => void (seen.states.push(state), seen.initial.push(initial)),
    onStatus: (status) => void seen.status.push(status),
    onPose: () => {},
    onSave: (save) => void (seen.save = save),
  };
  return { seen, events };
}

test('a guest gets the opposite room and the state so far', async () => {
  const [a, b] = loopbackPair();
  const h = recorder();
  const g = recorder();
  const host = hostSession(a, newHostSave('living', 1, true), h.events);
  host.dispatch({ type: 'breaker/toggle', index: 2 });
  const guest = guestSession(b, 'g', g.events);
  await settle();
  expect(guest.role).toBe('kitchen');
  expect(g.seen.states.at(-1)).toEqual(h.seen.states.at(-1));
  expect(g.seen.initial).toEqual([true]);
  expect(h.seen.status.at(-1)).toBe('playing');
});

test('a guest intent runs on the host and both sides end up equal', async () => {
  const [a, b] = loopbackPair();
  const h = recorder();
  const g = recorder();
  hostSession(a, newHostSave('kitchen', 1, true), h.events);
  const guest = guestSession(b, 'g', g.events);
  await settle();
  guest.dispatch({ type: 'breaker/toggle', index: 2 });
  await settle();
  expect(h.seen.states.at(-1)!.breakers.switches[2]).toBe(false);
  expect(g.seen.states.at(-1)).toEqual(h.seen.states.at(-1));
  expect(g.seen.initial.at(-1)).toBe(false);
});

test('the kitchen can turn the knob but not flip the switches', async () => {
  const [a] = loopbackPair();
  const h = recorder();
  const host = hostSession(a, newHostSave('kitchen', 1, true), h.events);
  host.dispatch({ type: 'breaker/toggle', index: 0 });
  expect(h.seen.states).toHaveLength(1);
  host.dispatch({ type: 'stove/turn-knob' });
  expect(h.seen.states.at(-1)!.breakers.knob.result).toBe('DEAD');
});

test('a host reload carries on from the save', () => {
  const h = recorder();
  hostSession(loopbackPair()[0], newHostSave('living', 1, true), h.events).dispatch({ type: 'breaker/toggle', index: 1 });
  const again = recorder();
  hostSession(loopbackPair()[0], JSON.parse(JSON.stringify(h.seen.save)), again.events);
  expect(again.seen.states[0]!.breakers.switches[1]).toBe(false);
  expect(again.seen.states[0]).toEqual(h.seen.states.at(-1)); // the same game, answers included
});

test('the host trips an overloaded main after a second, and the guest sees it', async () => {
  const [a, b] = loopbackPair();
  const h = recorder();
  const g = recorder();
  hostSession(a, newHostSave('kitchen', 1, true), h.events);
  const guest = guestSession(b, 'g', g.events);
  await settle();
  guest.dispatch({ type: 'breaker/lift-main' });
  await settle();
  expect(g.seen.states.at(-1)!.breakers.main).toBe(true);
  await new Promise((resolve) => setTimeout(resolve, 1100));
  expect(g.seen.states.at(-1)!.breakers).toMatchObject({ main: false, trips: 1 });
  expect(h.seen.save!.log.at(-1)).toMatchObject({ by: 'game', did: 'main trips' });
});
