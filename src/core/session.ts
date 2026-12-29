import type { Transport } from '../net/transport';
import { initialState, nextTick, reduce, tick } from './reduce';
import { otherRole, type GameState, type Intent, type Pose, type Role } from './types';

/** Bump when a message or GameState changes shape, so stale tabs say so instead of misbehaving. */
export const PROTOCOL = 3;

type Message =
  | { t: 'hello'; v: number; token: string }
  | { t: 'welcome'; v: number; role: Role; state: GameState }
  | { t: 'state'; state: GameState }
  | { t: 'intent'; intent: Intent }
  | { t: 'pose'; pose: Pose }
  | { t: 'refused'; reason: 'full' | 'version' };

export type Status = 'waiting' | 'playing' | 'partner-left' | 'full' | 'version';

export interface SessionEvents {
  /** `initial` is true when the state should appear without animation or sound. */
  onState(state: GameState, initial: boolean): void;
  onStatus(status: Status): void;
  onPose(pose: Pose | null): void;
  /** Host only: called on every change so the room survives a page reload. */
  onSave?(save: HostSave): void;
}

export interface HostSave {
  /** The PROTOCOL that wrote it. A save from another version is not usable. */
  v: number;
  role: Role;
  state: GameState;
  /** Identifies the guest who owns the other seat, so a reload keeps it. */
  guestToken: string | null;
  /** Everything both players did, for looking back at a playtest. */
  log: LogEntry[];
}

export interface LogEntry {
  at: number;
  by: Role | 'game';
  did: string;
  main: boolean;
  load: number;
  trips: number;
}

function describe(intent: Intent, { breakers }: GameState): string {
  switch (intent.type) {
    case 'breaker/toggle':
      return `switch ${intent.index + 1} ${breakers.switches[intent.index] ? 'on' : 'off'}`;
    case 'breaker/label':
      return `label ${intent.index + 1} "${breakers.labels[intent.index]}"`;
    case 'breaker/lift-main':
      return 'lift main';
    case 'stove/turn-knob':
      return `knob ${breakers.knob.result}`;
  }
}

export interface Session {
  readonly role: Role | null;
  dispatch(intent: Intent): void;
  sendPose(pose: Pose): void;
  close(): void;
}

/**
 * The player who made the room runs the rules. The other player sends requests
 * and receives whole states, so the two screens cannot drift apart.
 */
export function hostSession(transport: Transport, save: HostSave, events: SessionEvents): Session {
  let { state, guestToken } = save;
  const { role } = save;
  const log = [...save.log];
  let guest: string | null = null;

  const post = (message: Message, peer: string) => transport.send(message, peer);
  const persist = () => events.onSave?.({ v: PROTOCOL, role, state, guestToken, log });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    clearTimeout(timer);
    const due = nextTick(state);
    if (due === null) return;
    timer = setTimeout(() => {
      const now = Date.now();
      const next = tick(state, now);
      if (next === state) schedule(); // the timer fired a hair early
      else commit(next, { by: 'game', did: 'main trips' });
    }, Math.max(0, due - Date.now()));
  };
  const commit = (next: GameState, entry: Pick<LogEntry, 'by' | 'did'>) => {
    const { main, load, trips } = next.breakers;
    log.push({ at: Date.now(), ...entry, main, load, trips });
    state = next;
    schedule();
    persist();
    if (guest) post({ t: 'state', state }, guest);
    events.onState(state, false);
  };
  const run = (by: Role, intent: Intent) => {
    const next = reduce(state, by, intent, Date.now());
    if (next !== state) commit(next, { by, did: describe(intent, next) });
  };

  transport.onMessage((raw, peer) => {
    const message = raw as Message;
    if (message?.t === 'hello') {
      if (message.v !== PROTOCOL) return post({ t: 'refused', reason: 'version' }, peer);
      // A seat is taken only while its owner is connected; the same guest may always return.
      if (guest && guest !== peer && message.token !== guestToken) return post({ t: 'refused', reason: 'full' }, peer);
      guest = peer;
      guestToken = message.token;
      persist();
      post({ t: 'welcome', v: PROTOCOL, role: otherRole(role), state }, peer);
      events.onStatus('playing');
    } else if (peer === guest && message?.t === 'intent') run(otherRole(role), message.intent);
    else if (peer === guest && message?.t === 'pose') events.onPose(message.pose);
  });
  transport.onLeave((peer) => {
    if (peer !== guest) return;
    guest = null;
    events.onPose(null);
    events.onStatus('partner-left');
  });

  events.onStatus('waiting');
  events.onState(state, true);
  persist();
  schedule();
  return {
    role,
    dispatch: (intent) => run(role, intent),
    sendPose: (pose) => guest && post({ t: 'pose', pose }, guest),
    close() {
      clearTimeout(timer);
      transport.close();
    },
  };
}

export function guestSession(transport: Transport, token: string, events: SessionEvents): Session {
  let role: Role | null = null;
  let host: string | null = null;

  transport.onJoin((peer) => transport.send({ t: 'hello', v: PROTOCOL, token } satisfies Message, peer));
  transport.onMessage((raw, peer) => {
    const message = raw as Message;
    if (message?.t === 'welcome') {
      if (message.v !== PROTOCOL) return events.onStatus('version');
      host = peer;
      role = message.role;
      events.onStatus('playing');
      events.onState(message.state, true);
    } else if (message?.t === 'refused' && !host) {
      events.onStatus(message.reason);
      transport.close(); // or this tab could take the seat while the host reloads
    } else if (peer === host && message?.t === 'state') events.onState(message.state, false);
    else if (peer === host && message?.t === 'pose') events.onPose(message.pose);
  });
  transport.onLeave((peer) => {
    if (peer !== host) return;
    host = null;
    events.onPose(null);
    events.onStatus('partner-left');
  });

  events.onStatus('waiting');
  return {
    get role() {
      return role;
    },
    dispatch: (intent) => host && transport.send({ t: 'intent', intent } satisfies Message, host),
    sendPose: (pose) => host && transport.send({ t: 'pose', pose } satisfies Message, host),
    close: () => transport.close(),
  };
}

export const newHostSave = (role: Role): HostSave => ({ v: PROTOCOL, role, state: initialState(), guestToken: null, log: [] });
