import { beforeAll, expect, test, vi } from 'vitest';
import { PROTOCOL, guestSession, hostSession, newHostSave as freshSave, spectatorSession, type HostSave, type Newcomer, type SessionEvents, type SpectatorEvents, type Status, type Visitor } from '../src/core/session';
import type { ArmPose, GameState, Pose, Role, Seen } from '../src/core/types';
import { loopbackPair, loopbackRoom, type Transport } from '../src/net/transport';

const settle = () => new Promise((resolve) => setTimeout(resolve, 100));

/** The first use of the crypto library is slow to load. */
beforeAll(() => crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, ['sign']).then((key) => crypto.subtle.sign('HMAC', key, new Uint8Array(1))));

const known = (token: string): Newcomer => ({ token, name: token, known: true });
const stranger = (token: string): Newcomer => ({ token, name: token, known: false });
/** With the second player already let in. */
const newHostSave: typeof freshSave = (...args) => ({ ...freshSave(...args), guest: { token: 'g', name: 'g' } });

function recorder() {
  const seen = { states: [] as GameState[], initial: [] as boolean[], status: [] as Status[], save: null as HostSave | null, visitors: [] as Visitor[], watched: [] as (string | null)[], voices: [] as (MediaStream | null)[], said: [] as string[], arms: [] as ArmPose[] };
  const events: SessionEvents = {
    onState: (state, initial) => void (seen.states.push(state), seen.initial.push(initial)),
    onStatus: (status) => void seen.status.push(status),
    onVisitors: (visitors) => void (seen.visitors = visitors),
    onWatched: (name) => void seen.watched.push(name),
    onVoice: (stream) => void seen.voices.push(stream),
    onSay: (text) => void seen.said.push(text),
    onArm: (arm) => void seen.arms.push(arm),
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
  const guest = guestSession(b, known('g'), g.events);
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
  const guest = guestSession(b, known('g'), g.events);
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
  const guest = guestSession(b, known('g'), g.events);
  await settle();
  guest.dispatch({ type: 'breaker/lift-main' });
  await settle();
  expect(g.seen.states.at(-1)!.breakers.main).toBe(true);
  await new Promise((resolve) => setTimeout(resolve, 1100));
  expect(g.seen.states.at(-1)!.breakers).toMatchObject({ main: false, trips: 1 });
  expect(h.seen.save!.log.at(-1)).toMatchObject({ by: 'game', did: 'main trips' });
});

function spectator() {
  const seen = { states: [] as GameState[], status: [] as Status[], cast: [] as [Record<Role, boolean>, Partial<Record<Role, string>>][], poses: [] as [Role, Pose][], arms: [] as ArmPose[], sees: {} as Partial<Record<Role, Seen>>, voices: {} as Partial<Record<Role, MediaStream | null>>, said: [] as string[], lost: [] as string[], silent: false };
  const events: SpectatorEvents = {
    onState: (state) => void seen.states.push(state),
    onStatus: (status) => void seen.status.push(status),
    onCast: (here, names) => void seen.cast.push([here, names]),
    onPose: (role, _, pose) => void seen.poses.push([role, pose]),
    onArm: (arm) => void seen.arms.push(arm),
    onSeen: (role, what) => void (seen.sees[role] = what),
    onVoice: (role, stream) => void (seen.voices[role] = stream),
    onVoiceLost: (role, lost) => void seen.lost.push(`${role} ${lost}`),
    isSilent: () => seen.silent,
    onSaid: (role, text) => void seen.said.push(`${role}: ${text}`),
  };
  return { seen, events };
}
/** Everything that reaches a transport, in either way. */
function tapped(transport: Transport) {
  const got: { t: string }[] = [];
  const streams: MediaStream[] = [];
  transport.onMessage((message) => got.push(message as { t: string }));
  transport.onStream!((stream) => streams.push(stream));
  return { got, streams };
}
const mic = (name: string) => ({ name, getAudioTracks: () => [{ readyState: 'live', muted: false }] }) as unknown as MediaStream;
const named = (stream: MediaStream | null | undefined) => (stream as unknown as { name: string } | null)?.name;
const pose = (x: number): Pose => ({ position: [x, 1.5, 0], yaw: 1, pitch: 0, fov: 62, aspect: 1.5 });

test('a stranger gets nothing until the host says yes, and is not asked about twice', async () => {
  const room = loopbackRoom();
  const h = recorder();
  const g = recorder();
  const host = hostSession(room.join('h'), freshSave('living', 1, true), h.events);
  host.setVoice(mic('host'));
  const end = room.join('s');
  const { got, streams } = tapped(end);
  const guest = guestSession(end, { token: 'secret', name: '  <b>Sam</b>\u202e and a very long name  ', known: false }, g.events);
  guest.setVoice(mic('guest'));
  await settle();
  expect(h.seen.visitors).toEqual([{ id: 's', name: '<b>Sam</b> and a ver', as: 'player' }]);
  host.dispatch({ type: 'breaker/toggle', index: 2 });
  await settle();
  expect(got.map(({ t }) => t)).toEqual(['host', 'asked']);
  expect(streams).toEqual([]);
  expect(h.seen.voices).toEqual([]);
  expect(g.seen.status).toEqual(['waiting', 'asking']);
  host.answer('s', true);
  await settle();
  expect(h.seen.visitors).toEqual([]);
  expect(g.seen.status.at(-1)).toBe('playing');
  expect(g.seen.states.at(-1)).toEqual(h.seen.states.at(-1));
  expect(streams).toHaveLength(1);
  expect(h.seen.voices).toHaveLength(1);
  expect(h.seen.save!.guest!.token).toBe('secret');
});

test('someone turned away is told, gets nothing, and cannot ask again on the same connection', async () => {
  const room = loopbackRoom();
  const h = recorder();
  const g = recorder();
  const host = hostSession(room.join('h'), freshSave('living', 1, true), h.events);
  const end = room.join('s');
  const { got } = tapped(end);
  guestSession(end, stranger('x'), g.events);
  await settle();
  host.answer('s', false);
  await settle();
  expect(g.seen.status.at(-1)).toBe('declined');
  expect(g.seen.states).toEqual([]);
  expect(got.map(({ t }) => t)).toEqual(['host', 'asked', 'refused']);
  const stubborn = room.join('t');
  await settle();
  const ask = () => stubborn.send({ t: 'in', token: 'y', name: 'y', as: 'player' }, 'h');
  ask();
  ask();
  await settle();
  expect(h.seen.visitors).toHaveLength(1);
  host.answer('t', false);
  ask();
  await settle();
  expect(h.seen.visitors).toEqual([]);
});

async function threeOfUs() {
  const room = loopbackRoom();
  const h = recorder();
  const g = recorder();
  const s = spectator();
  const host = hostSession(room.join('h'), newHostSave('living', 1, true), h.events);
  const guest = guestSession(room.join('g'), known('g'), g.events);
  host.setVoice(mic('host'));
  guest.setVoice(mic('guest'));
  await settle();
  const end = room.join('s');
  const tap = tapped(end);
  const watching = spectatorSession(end, stranger('s'), s.events);
  await settle();
  return { room, h, g, s, host, guest, tap, watching, end };
}

test('a spectator waits for a yes, then sees and hears both players', async () => {
  const { h, g, s, host, guest, tap } = await threeOfUs();
  expect(h.seen.visitors).toEqual([{ id: 's', name: 's', as: 'spectator' }]);
  guest.sendPose(pose(1));
  host.say('private');
  await settle();
  expect(tap.streams).toEqual([]);
  expect(tap.got.map(({ t }) => t).sort()).toEqual(['asked', 'hello', 'host']);
  expect(g.seen.watched.at(-1)).toBe(null);

  host.answer('s', true);
  await settle();
  expect(s.seen.states.at(-1)).toEqual(h.seen.states.at(-1));
  expect(h.seen.watched.at(-1)).toBe('s');
  expect(g.seen.watched.at(-1)).toBe('s');
  expect([named(s.seen.voices.living), named(s.seen.voices.kitchen)]).toEqual(['host', 'guest']);
  expect(s.seen.cast.at(-1)).toEqual([{ living: true, kitchen: true }, { kitchen: 'g' }]);

  guest.dispatch({ type: 'stove/turn-knob' });
  host.sendPose(pose(3));
  guest.sendPose(pose(4));
  guest.sendSeen({ paper: 'note' });
  host.say('hello');
  guest.say('hi');
  await settle();
  expect(s.seen.states.at(-1)!.breakers.knob.turns).toBe(1);
  expect(s.seen.poses).toEqual([['living', pose(3)], ['kitchen', pose(4)]]);
  expect(s.seen.sees.kitchen).toEqual({ paper: 'note' });
  expect(s.seen.said).toEqual(['living: hello', 'kitchen: hi']);

  // Only the living room has the arm's handle.
  host.sendArm({ x: 0.5, y: -0.25, icing: true });
  guest.sendArm({ x: 0, y: 0, icing: false });
  await settle();
  expect([h.seen.arms, g.seen.arms, s.seen.arms]).toEqual([[], [{ x: 0.5, y: -0.25, icing: true }], [{ x: 0.5, y: -0.25, icing: true }]]);
});

test('a spectator cannot act, speak, or be heard, and there is only one', async () => {
  const { room, h, g, host, end } = await threeOfUs();
  host.answer('s', true);
  await settle();
  const before = h.seen.states.length;
  for (const to of ['h', 'g']) {
    end.send({ t: 'intent', intent: { type: 'breaker/toggle', index: 2 } }, to);
    end.send({ t: 'say', text: 'the answer is 4' }, to);
    end.sendStream!(mic('spectator'), to);
  }
  await settle();
  expect(h.seen.states).toHaveLength(before);
  expect([...h.seen.said, ...g.seen.said]).toEqual([]);
  expect(h.seen.voices.map(named)).toEqual(['guest']);
  expect(g.seen.voices.map(named)).toEqual(['host']);
  const second = spectator();
  spectatorSession(room.join('s2'), stranger('s2'), second.events);
  await settle();
  expect(second.seen.status.at(-1)).toBe('watched');
  expect(second.seen.states).toEqual([]);
});

test('a spectator leaving changes nothing for the players, and comes back without asking', async () => {
  const { room, h, g, host, guest, watching } = await threeOfUs();
  host.answer('s', true);
  await settle();
  const [states, statuses] = [h.seen.states.length, h.seen.status.length];
  void watching.close();
  await settle();
  expect(h.seen.states).toHaveLength(states);
  expect(h.seen.status).toHaveLength(statuses);
  expect(g.seen.watched.at(-1)).toBe(null);
  const again = spectator();
  spectatorSession(room.join('s-again'), known('s'), again.events);
  await settle();
  expect(again.seen.status.at(-1)).toBe('playing');
  expect(h.seen.visitors).toEqual([]);
  guest.sendPose(pose(5));
  await settle();
  expect(again.seen.poses).toEqual([['kitchen', pose(5)]]);
});

test('where the spectator and the second player cannot connect, the host passes the camera on', async () => {
  const room = loopbackRoom();
  const s = spectator();
  const h = recorder();
  const host = hostSession(room.join('h'), newHostSave('living', 1, true), h.events);
  const end = room.join('g');
  const guest = guestSession({ ...end, sendQuick: (n, peer) => peer !== 's' && end.sendQuick(n, peer) }, known('g'), recorder().events);
  spectatorSession(room.join('s'), stranger('s'), s.events);
  await settle();
  host.answer('s', true);
  await settle();
  guest.sendPose(pose(6));
  await settle();
  expect(s.seen.poses).toEqual([['kitchen', pose(6)]]);
});

test('a host that vanished without a goodbye is replaced by the one that proves itself, and by nobody else', async () => {
  const room = loopbackRoom();
  const h = recorder();
  const g = recorder();
  hostSession(room.join('h'), newHostSave('living', 1, true), h.events);
  const guest = guestSession(room.join('g'), known('g'), g.events);
  await settle();
  const statuses = g.seen.status.length;

  const thief = room.join('thief');
  const { got } = tapped(thief);
  await settle();
  thief.send({ t: 'host', proofs: ['guess'] }, 'g');
  thief.send({ t: 'welcome', role: 'kitchen', state: h.seen.states[0] }, 'g');
  await settle();
  expect(got.every(({ t }) => t === 'hello')).toBe(true); // never the token

  const back = recorder();
  hostSession(room.join('h2'), JSON.parse(JSON.stringify(h.seen.save)), back.events); // 'h' never left
  await settle();
  expect(g.seen.status.slice(statuses)).toEqual(['playing']);
  guest.dispatch({ type: 'stove/turn-knob' });
  await settle();
  expect(back.seen.states.at(-1)!.breakers.knob.turns).toBe(1);
  expect(h.seen.states.at(-1)!.breakers.knob.turns).toBe(0);
});

test('a page from another version is told so', async () => {
  const room = loopbackRoom();
  hostSession(room.join('h'), newHostSave('living', 1, true), recorder().events);
  const old = room.join('old');
  const { got } = tapped(old);
  old.onJoin((peer) => old.send({ t: 'hello', v: PROTOCOL - 1, token: 'g' }, peer));
  await settle();
  expect(got).toEqual([{ t: 'refused', reason: 'version' }]);
});

test('while the host reloads, the second player keeps knowing about the spectator, and their voice is not interrupted', async () => {
  const room = loopbackRoom();
  const h = recorder();
  const g = recorder();
  const s = spectator();
  const first = room.join('h');
  const host = hostSession(first, newHostSave('living', 1, true), h.events);
  const end = room.join('g');
  let stopped = 0;
  const guest = guestSession({ ...end, stopStream: (_, peer) => void (peer === 's' && stopped++) }, known('g'), g.events);
  guest.setVoice(mic('guest'));
  spectatorSession(room.join('s'), stranger('s'), s.events);
  await settle();
  host.answer('s', true);
  await settle();
  const from = g.seen.watched.length;
  void host.close();
  hostSession(room.join('h2'), JSON.parse(JSON.stringify(h.seen.save)), recorder().events);
  await settle();
  expect(g.seen.watched.slice(from).every((name) => name === 's')).toBe(true);
  expect(g.seen.watched.at(-1)).toBe('s');
  expect(stopped).toBe(0);
  expect(s.seen.status.at(-1)).toBe('playing');
});

/** A spectator who is let in, while the clock that looks for missing voices is ours. */
async function listening({ lose = false, passable = true } = {}) {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const room = loopbackRoom();
  const h = recorder();
  const s = spectator();
  const sent: string[] = [];
  /** Notes every voice sent, and drops the ones that may not arrive. */
  const through = (id: string, passes: (peer: string, passedOn: boolean) => boolean): Transport => {
    const end = room.join(id);
    return {
      ...end,
      sendStream(stream, peer, passedOn = false) {
        sent.push(`${named(stream)} to ${peer}${passedOn ? ' passed on' : ''}`);
        if (passes(peer, passedOn)) end.sendStream!(stream, peer, passedOn);
      },
      stopStream: (stream, peer) => void sent.push(`stop ${named(stream)} to ${peer}`),
    };
  };
  const host = hostSession(through('h', (_, passedOn) => !passedOn || passable), newHostSave('living', 1, true), h.events);
  const guest = guestSession(through('g', (peer) => peer !== 's' || !lose), known('g'), recorder().events);
  host.setVoice(mic('host'));
  guest.setVoice(mic('guest'));
  const watching = spectatorSession(room.join('s'), stranger('s'), s.events);
  await settle();
  host.answer('s', true);
  await settle();
  const wait = async (seconds: number) => {
    vi.advanceTimersByTime(seconds * 1000);
    await settle();
  };
  return { room, h, s, sent, guest, watching, wait };
}

test('a voice that does not reach the spectator is passed on by the host, until that player leaves', async () => {
  const { room, s, sent, guest, wait } = await listening({ lose: true });
  await wait(4);
  expect(named(s.seen.voices.kitchen)).toBeUndefined();
  await wait(2);
  expect(sent.filter((x) => x.endsWith('passed on'))).toEqual(['guest to s passed on']);
  expect(named(s.seen.voices.kitchen)).toBe('guest');
  expect(named(s.seen.voices.living)).toBe('host');
  await wait(30);
  expect(s.seen.lost).toEqual([]);

  void guest.close();
  await settle();
  expect(sent.at(-1)).toBe('stop guest to s');
  expect(s.seen.voices.kitchen).toBe(null);
  // The next one is heard directly, so the host does nothing.
  const back = guestSession(room.join('g2'), known('g'), recorder().events);
  back.setVoice(mic('back'));
  await settle();
  await wait(30);
  expect(named(s.seen.voices.kitchen)).toBe('back');
  expect(sent.filter((x) => x.startsWith('back'))).toEqual([]);
  vi.useRealTimers();
});

test('the host passes on nothing while voices arrive, and does when one is only silence', async () => {
  const { s, sent, wait } = await listening();
  await wait(30);
  expect(sent.filter((x) => x.endsWith('passed on'))).toEqual([]);
  s.seen.silent = true;
  await wait(6);
  expect(sent.at(-1)).toBe('guest to s passed on');
  vi.useRealTimers();
});

test('the spectator is told about a voice that cannot be brought to them, but not about a player without one', async () => {
  const { s, guest, wait } = await listening({ lose: true, passable: false });
  await wait(14);
  expect(s.seen.lost).toEqual(['kitchen true']);
  void guest.close();
  await settle();
  await wait(30);
  expect(s.seen.lost).toEqual(['kitchen true', 'kitchen false']);
  vi.useRealTimers();
});

test('only the spectator can have a voice passed on', async () => {
  const { room, sent, wait } = await listening();
  room.join('x').send({ t: 'relay' }, 'h');
  await wait(1);
  expect(sent.filter((x) => x.endsWith('passed on'))).toEqual([]);
  vi.useRealTimers();
});
