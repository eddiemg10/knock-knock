import type { Transport } from '../net/transport';
import { canTalk } from '../puzzles/opening';
import { initialState, nextTick, reduce, skippedState, tick } from './reduce';
import { otherRole, type GameState, type Intent, type Pose, type Role } from './types';

/** Bump when a message or GameState changes shape, so stale tabs say so instead of misbehaving. */
export const PROTOCOL = 10;

type Message =
  | { t: 'hello'; v: number; token: string }
  | { t: 'welcome'; v: number; role: Role; state: GameState }
  | { t: 'state'; state: GameState }
  | { t: 'intent'; intent: Intent }
  | { t: 'pose'; pose: Pose }
  /** Typed over the radio, for a player without a microphone. Never part of the game state. */
  | { t: 'say'; text: string }
  | { t: 'refused'; reason: 'full' | 'version' };

export type Status = 'waiting' | 'playing' | 'partner-left' | 'full' | 'version';

export interface SessionEvents {
  /** `initial` is true when the state should appear without animation or sound. */
  onState(state: GameState, initial: boolean): void;
  onStatus(status: Status): void;
  onPose(pose: Pose | null): void;
  /** The other player's voice, or null when it stops. */
  onVoice?(stream: MediaStream | null): void;
  /** Something the other player typed. Untrusted text: show it as text only. */
  onSay?(text: string): void;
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

export const SAY_MAX = 140;
const cleanSay = (text: unknown): string => (typeof text === 'string' ? [...text.trim()].slice(0, SAY_MAX).join('') : '');

/**
 * The local microphone, sent to the partner's connection and nobody else's:
 * a refused third person is briefly connected too, and must hear nothing.
 */
function voiceLink(transport: Transport, events: SessionEvents) {
  let partner: string | null = null;
  let mine: MediaStream | null = null;
  let sentTo: string | null = null;
  /** A stream can arrive just before the welcome that says who the partner is. */
  const early = new Map<string, MediaStream>();
  const send = () => {
    if (!mine || !partner || sentTo === partner) return;
    sentTo = partner;
    transport.sendStream?.(mine, partner);
  };
  transport.onStream?.((stream, peer) => {
    if (peer === partner) events.onVoice?.(stream);
    else early.set(peer, stream);
  });
  return {
    setPartner(peer: string | null) {
      if (peer !== partner) {
        if (partner) events.onVoice?.(null);
        sentTo = null;
      }
      partner = peer;
      const waiting = peer && early.get(peer);
      if (waiting) events.onVoice?.(waiting);
      if (peer) early.delete(peer);
      send();
    },
    setMine(stream: MediaStream) {
      mine = stream;
      sentTo = null;
      send();
    },
  };
}

function describe(intent: Intent, role: Role, { breakers, card, cups, ending, fellows, mixing, opening, oven, photos }: GameState): string {
  switch (intent.type) {
    case 'hint/ask':
      return 'hint yes';
    case 'hint/decline':
      return 'hint no';
    case 'door/knock':
      return 'knock';
    case 'tin/turn':
      return `tin ${opening.wheels[role].join('')}`;
    case 'tin/try':
      return `tin ${opening.wheels[role].join('')} ${opening.open[role] ? 'OPEN' : 'shut'}`;
    case 'item/slide':
      return `slide ${intent.item}`;
    case 'card/place':
      return card.onStove ? 'card on stove' : 'card off stove';
    case 'stove/flame':
      return `flame ${intent.flame + 1} ${card.revealed ? 'REVEALED' : card.flames.length ? '' : 'faded'}`.trim();
    case 'cupboard/turn':
      return `cupboard ${photos.wheels.join('')}`;
    case 'cupboard/try':
      return `cupboard ${photos.wheels.join('')} ${photos.open ? 'OPEN' : 'shut'}`;
    case 'desk/unlock':
      return 'unlock desk';
    case 'cups/scoop':
      return `${intent.into} + ${intent.cup}`;
    case 'cups/empty':
      return 'tip the bowls out';
    case 'cups/try':
      return `amounts ${cups.solved ? 'RIGHT' : 'wrong'}`;
    case 'pages/move':
      return `pages ${mixing.string.join(' ')}`;
    case 'pages/try':
      return `pages ${mixing.solved ? 'RIGHT' : 'wrong'}`;
    case 'tray/lay':
      return `tray ${fellows.tray.map((tile) => tile ?? '-').join(' ')}`;
    case 'tray/try':
      return `tray tried, now round ${fellows.round + 1}`;
    case 'jar/pick':
      return `jar ${intent.index + 1} ${fellows.solved ? 'RIGHT' : 'wrong'}`;
    case 'timer/set':
      return `timer ${oven.timer}`;
    case 'oven/turn':
      return `oven mark ${oven.mark}`;
    case 'oven/hold':
      return `oven ${intent.on ? 'hold' : 'let go'}${oven.baking ? ' BAKING' : ''}`;
    case 'candles/light':
      return 'light candles';
    case 'candles/blow':
      return `blow ${intent.on ? 'on' : 'off'}${ending.won ? ' WON' : ''}`;
    case 'panel/unlock':
      return 'unlock panel';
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
  /** Send this microphone to the other player, now and after any reconnect. */
  setVoice(stream: MediaStream): void;
  /** Send typed words. Returns what was sent, or an empty string if nothing was. */
  say(text: string): string;
  /** Resolves once the room can be joined again. */
  close(): void | Promise<void>;
}

const LET_GO: readonly Intent[] = [{ type: 'oven/hold', on: false }, { type: 'candles/blow', on: false }];

/**
 * The player who made the room runs the rules. The other player sends requests
 * and receives whole states, so the two screens cannot drift apart.
 */
export function hostSession(transport: Transport, save: HostSave, events: SessionEvents): Session {
  let { state, guestToken } = save;
  const { role } = save;
  /** Nobody can still be holding something after a reload or a lost connection. */
  const letGo = (who: Role) => LET_GO.reduce((s, intent) => reduce(s, who, intent, Date.now()), state);
  state = letGo(role);
  state = letGo(otherRole(role));
  const log = [...save.log];
  let guest: string | null = null;
  const voice = voiceLink(transport, events);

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
      else commit(next, { by: 'game', did: next.breakers.trips === state.breakers.trips ? 'hint unlocks' : 'main trips' });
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
  const guestLetsGo = () => {
    const next = letGo(otherRole(role));
    if (next !== state) commit(next, { by: otherRole(role), did: 'lets go' });
  };
  const run = (by: Role, intent: Intent) => {
    const next = reduce(state, by, intent, Date.now());
    if (next !== state) commit(next, { by, did: describe(intent, by, next) });
  };

  transport.onMessage((raw, peer) => {
    const message = raw as Message;
    if (message?.t === 'hello') {
      if (message.v !== PROTOCOL) return post({ t: 'refused', reason: 'version' }, peer);
      // A seat is taken only while its owner is connected; the same guest may always return.
      if (guest && guest !== peer && message.token !== guestToken) return post({ t: 'refused', reason: 'full' }, peer);
      if (guest !== peer) guestLetsGo();
      guest = peer;
      guestToken = message.token;
      persist();
      post({ t: 'welcome', v: PROTOCOL, role: otherRole(role), state }, peer);
      events.onStatus('playing');
      voice.setPartner(peer);
    } else if (peer === guest && message?.t === 'say') {
      const text = cleanSay(message.text);
      if (text && canTalk(state.opening)) events.onSay?.(text);
    } else if (peer === guest && message?.t === 'intent') run(otherRole(role), message.intent);
    else if (peer === guest && message?.t === 'pose') events.onPose(message.pose);
  });
  transport.onLeave((peer) => {
    if (peer !== guest) return;
    guest = null;
    guestLetsGo();
    voice.setPartner(null);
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
    setVoice: voice.setMine,
    say(raw) {
      const text = cleanSay(raw);
      if (!text || !guest || !canTalk(state.opening)) return '';
      post({ t: 'say', text }, guest);
      return text;
    },
    close() {
      clearTimeout(timer);
      return transport.close();
    },
  };
}

export function guestSession(transport: Transport, token: string, events: SessionEvents): Session {
  let role: Role | null = null;
  let host: string | null = null;
  let talking = false;
  const voice = voiceLink(transport, events);

  transport.onJoin((peer) => transport.send({ t: 'hello', v: PROTOCOL, token } satisfies Message, peer));
  transport.onMessage((raw, peer) => {
    const message = raw as Message;
    if (message?.t === 'welcome') {
      if (message.v !== PROTOCOL) return events.onStatus('version');
      host = peer;
      role = message.role;
      events.onStatus('playing');
      talking = canTalk(message.state.opening);
      events.onState(message.state, true);
      voice.setPartner(peer);
    } else if (message?.t === 'refused' && !host) {
      events.onStatus(message.reason);
      transport.close(); // or this tab could take the seat while the host reloads
    } else if (peer === host && message?.t === 'state') {
      talking = canTalk(message.state.opening);
      events.onState(message.state, false);
    } else if (peer === host && message?.t === 'say') {
      const text = cleanSay(message.text);
      if (text && talking) events.onSay?.(text);
    }
    else if (peer === host && message?.t === 'pose') events.onPose(message.pose);
  });
  transport.onLeave((peer) => {
    if (peer !== host) return;
    host = null;
    voice.setPartner(null);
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
    setVoice: voice.setMine,
    say(raw) {
      const text = cleanSay(raw);
      if (!text || !host || !talking) return '';
      transport.send({ t: 'say', text } satisfies Message, host);
      return text;
    },
    close: () => transport.close(),
  };
}

export const newHostSave = (role: Role, seed: number, skipOpening = false): HostSave => ({
  v: PROTOCOL,
  role,
  state: (skipOpening ? skippedState : initialState)(seed),
  guestToken: null,
  log: [],
});
