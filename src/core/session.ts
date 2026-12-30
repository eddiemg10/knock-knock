import type { Transport } from '../net/transport';
import { canTalk } from '../puzzles/opening';
import { packArm, packPose, unpackArm, unpackPose } from './pose';
import { initialState, nextTick, reduce, skippedState, tick } from './reduce';
import { ROLES, otherRole, type ArmPose, type GameState, type Intent, type Pose, type Role, type Seen } from './types';

/** Bump when a message or GameState changes shape, so stale tabs say so instead of misbehaving. */
export const PROTOCOL = 14;

/** Play, or only watch and listen. */
export type Part = 'player' | 'spectator';

/**
 * Who is who: everybody in a room is connected to everybody else, wanted or not. So the only thing
 * said to a stranger is a `hello` with nothing private in it. The host answers `host`, the newcomer
 * asks to come `in`, and nothing about the game or a voice goes to them before the host has said yes.
 */
type Message =
  /** To everyone. `nonce` is for the host to prove itself with. */
  | { t: 'hello'; v: number; nonce: string }
  /** `proofs` shows that it knows the token of someone it let in before, without saying it. */
  | { t: 'host'; proofs: string[] }
  | { t: 'in'; token: string; name: string; as: Part }
  /** The host has been asked. */
  | { t: 'asked' }
  | { t: 'refused'; reason: Refusal }
  | { t: 'welcome'; role: Role; state: GameState }
  | { t: 'state'; state: GameState }
  | { t: 'intent'; intent: Intent }
  /** Typed over the radio, for a player without a microphone. Never part of the game state. */
  | { t: 'say'; text: string }
  /** What only this player's own screen knows. Only sent while someone watches. */
  | { t: 'seen'; seen: Seen }
  /** Host to the other player: who is watching. */
  | { t: 'watched'; by: Watcher | null }
  /** Host to the spectator. */
  | { t: 'watch'; host: Role; state: GameState }
  /** `talks`: the host is getting the other player's voice, so the spectator should too. */
  | { t: 'cast'; guest: string | null; name: string; talks: boolean }
  | { t: 'said'; by: Role; text: string }
  | { t: 'sees'; by: Role; seen: Seen }
  /** Spectator to the host: the other player's voice does not reach me, please pass it on. */
  | { t: 'relay' };

export type Refusal = 'full' | 'watched' | 'version' | 'declined';
export type Status = 'waiting' | 'asking' | 'playing' | 'partner-left' | Refusal;

/** The spectator, as the players know them. */
export interface Watcher {
  peer: string;
  name: string;
}

/** Someone at the door. The name is theirs to choose: show it as text only. */
export interface Visitor {
  id: string;
  name: string;
  as: Part;
}

export interface SessionEvents {
  /** `initial` is true when the state should appear without animation or sound. */
  onState(state: GameState, initial: boolean): void;
  onStatus(status: Status): void;
  /** The other player's voice, or null when it stops. */
  onVoice?(stream: MediaStream | null): void;
  /** Something the other player typed. Untrusted text: show it as text only. */
  onSay?(text: string): void;
  /** The living room moved the icing arm. */
  onArm?(arm: ArmPose): void;
  /** The spectator's name, or null when nobody is watching. */
  onWatched?(name: string | null): void;
  /** Host only: everyone waiting for a yes or no, oldest first. */
  onVisitors?(visitors: Visitor[]): void;
  /** Host only: called on every change so the room survives a page reload. */
  onSave?(save: HostSave): void;
}

/** Somebody the host let in. The token brings them back after a reload without asking again. */
export interface Person {
  token: string;
  name: string;
}

export interface HostSave {
  /** The PROTOCOL that wrote it. A save from another version is not usable. */
  v: number;
  role: Role;
  state: GameState;
  guest: Person | null;
  spectator: Person | null;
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
export const NAME_MAX = 20;
/** More than this many at the door at once is not friends. */
const VISITORS_MAX = 4;
const clean = (text: unknown, max: number): string => (typeof text === 'string' ? [...text.replace(/[\p{Cc}\p{Cf}]/gu, '').trim()].slice(0, max).join('') : '');
const cleanSay = (text: unknown) => clean(text, SAY_MAX);
export const cleanName = (text: unknown) => clean(text, NAME_MAX);
const SEEN_MAX = 8000;
/** The scene that draws it checks the contents. */
const cleanSeen = (seen: unknown): Seen => (typeof seen === 'object' && seen !== null && JSON.stringify(seen).length <= SEEN_MAX ? (seen as Seen) : {});

/** Shows knowledge of `token` to `peer` without revealing it. Naming the peer stops anyone from passing on another's proof. */
async function prove(token: string, nonce: string, peer: string): Promise<string> {
  const bytes = (text: string) => new TextEncoder().encode(text);
  const key = await crypto.subtle.importKey('raw', bytes(token), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signed = await crypto.subtle.sign('HMAC', key, bytes(`${nonce} ${peer}`));
  return Array.from(new Uint8Array(signed), (n) => n.toString(16).padStart(2, '0')).join('');
}

/**
 * Voices. The local microphone goes to the people named in `talkTo` and to nobody else, and only
 * the people named in `hearFrom` are heard: strangers are briefly connected too.
 */
function voiceLink(transport: Transport, onVoice: (stream: MediaStream | null, peer: string) => void) {
  let mine: MediaStream | null = null;
  let audience: string[] = [];
  let sources: string[] = [];
  const present = new Set<string>();
  const sentTo = new Set<string>();
  /** Kept from anyone, because a stream can arrive just before the message that says who they are. */
  const streams = new Map<string, MediaStream>();
  const send = () => {
    if (!mine) return;
    for (const peer of audience) {
      if (sentTo.has(peer) || !present.has(peer)) continue;
      sentTo.add(peer);
      transport.sendStream?.(mine, peer);
    }
  };
  transport.onJoin((peer) => {
    present.add(peer);
    send();
  });
  transport.onLeave((peer) => {
    present.delete(peer);
    sentTo.delete(peer);
    if (streams.delete(peer) && sources.includes(peer)) onVoice(null, peer);
  });
  transport.onStream?.((stream, peer, passedOn) => {
    if (passedOn) return; // not this peer's own voice
    streams.set(peer, stream);
    if (sources.includes(peer)) onVoice(stream, peer);
  });
  return {
    talkTo(...peers: (string | null | undefined)[]) {
      audience = peers.filter((peer) => typeof peer === 'string');
      for (const peer of sentTo) {
        if (audience.includes(peer)) continue;
        sentTo.delete(peer);
        if (mine) transport.stopStream?.(mine, peer);
      }
      send();
    },
    hearFrom(...peers: (string | null)[]) {
      const before = sources;
      sources = peers.filter((peer) => peer !== null);
      for (const peer of before) if (!sources.includes(peer) && streams.has(peer)) onVoice(null, peer);
      for (const peer of sources) if (!before.includes(peer) && streams.has(peer)) onVoice(streams.get(peer)!, peer);
    },
    setMine(stream: MediaStream) {
      if (stream !== mine) {
        if (mine) for (const peer of sentTo) transport.stopStream?.(mine, peer);
        sentTo.clear();
      }
      mine = stream;
      send();
    },
  };
}

function describe(intent: Intent, role: Role, { breakers, card, cups, ending, fellows, icing, mixing, opening, oven, photos }: GameState): string {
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
    case 'cups/back':
      return `${intent.from} - one scoop`;
    case 'cups/try':
      return `amounts ${cups.solved ? 'RIGHT' : 'wrong'}`;
    case 'bowl/put':
      return `bowl ${mixing.bowl.join(' ') || 'empty'}`;
    case 'bowl/mix':
      return `mix ${mixing.solved ? 'RIGHT' : 'wrong'}`;
    case 'jar/pick':
      return `jars down: ${fellows.picked.map((i) => i + 1).join(' ') || 'none'}`;
    case 'jar/pinch':
      return `pinch ${fellows.solved ? 'RIGHT' : 'wrong'}`;
    case 'timer/set':
      return `timer ${oven.timer}`;
    case 'oven/turn':
      return `oven mark ${oven.mark}`;
    case 'oven/hold':
      return `oven ${intent.on ? 'hold' : 'let go'}${oven.baking ? ' BAKING' : ''}`;
    case 'icing/reach':
      return icing.solved ? 'icing DONE' : `icing line ${icing.line + 1} flower ${icing.flower}`;
    case 'icing/slip':
      return `icing slips (${icing.slips})`;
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
  /** This player's camera, for the spectator. Does nothing when nobody is watching. */
  sendPose(pose: Pose): void;
  /** Living room only: where the icing arm is now, for everyone else. Late ones are worthless, so some may be lost. */
  sendArm(arm: ArmPose): void;
  /** What only this player's own screen knows, such as the note in their hand. */
  sendSeen(seen: Seen): void;
  /** Send this microphone to the other player and the spectator, now and after any reconnect. */
  setVoice(stream: MediaStream): void;
  /** Send typed words. Returns what was sent, or an empty string if nothing was. */
  say(text: string): string;
  /** Host only: let a visitor in, or not. */
  answer(id: string, yes: boolean): void;
  /** Resolves once the room can be joined again. */
  close(): void | Promise<void>;
}

const LET_GO: readonly Intent[] = [{ type: 'oven/hold', on: false }, { type: 'candles/blow', on: false }];

/**
 * The player who made the room runs the rules. The other player sends requests
 * and receives whole states, so the two screens cannot drift apart.
 */
export function hostSession(transport: Transport, save: HostSave, events: SessionEvents): Session {
  let { state } = save;
  const { role } = save;
  /** Nobody can still be holding something after a reload or a lost connection. */
  const letGo = (who: Role) => LET_GO.reduce((s, intent) => reduce(s, who, intent, Date.now()), state);
  state = letGo(role);
  state = letGo(otherRole(role));
  const log = [...save.log];
  /** Who has been let in, and through which connection they are here now. */
  const seats: Record<Part, { person: Person | null; peer: string | null }> = {
    player: { person: save.guest, peer: null },
    spectator: { person: save.spectator, peer: null },
  };
  const { player: guest, spectator } = seats;
  const visitors = new Map<string, Person & { as: Part }>();
  /** Told no. They stay connected, so without this they could ask again and again. */
  const declined = new Set<string>();
  const sees: Record<Role, Seen> = { kitchen: {}, living: {} };
  let guestVoice: MediaStream | null = null;
  /** The spectator who asked for the other player's voice, because it does not reach them directly. */
  let relayTo: string | null = null;
  let relayed: { stream: MediaStream; peer: string } | null = null;
  const relay = () => {
    if (relayTo !== spectator.peer) relayTo = null;
    if (relayed && relayed.stream === guestVoice && relayed.peer === relayTo) return;
    if (relayed) transport.stopStream?.(relayed.stream, relayed.peer);
    relayed = guestVoice && relayTo !== null ? { stream: guestVoice, peer: relayTo } : null;
    if (relayed) transport.sendStream?.(relayed.stream, relayed.peer, true);
  };
  const voice = voiceLink(transport, (stream) => {
    guestVoice = stream;
    if (!stream) relayTo = null; // a new voice may well reach the spectator by itself
    events.onVoice?.(stream);
    cast();
    relay();
  });

  const post = (message: Message, peer: string | null) => peer !== null && transport.send(message, peer);
  const persist = () => events.onSave?.({ v: PROTOCOL, role, state, guest: guest.person, spectator: spectator.person, log });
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
    post({ t: 'state', state }, guest.peer);
    post({ t: 'state', state }, spectator.peer);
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

  const cast = () => post({ t: 'cast', guest: guest.peer, name: guest.person?.name ?? '', talks: guestVoice !== null }, spectator.peer);
  /** Tell everyone who is allowed to know who is here. */
  const introduce = () => {
    voice.talkTo(guest.peer, spectator.peer);
    voice.hearFrom(guest.peer);
    const by = spectator.peer !== null ? { peer: spectator.peer, name: spectator.person!.name } : null;
    post({ t: 'watched', by }, guest.peer);
    cast();
    relay();
    events.onWatched?.(by && by.name);
  };
  const ask = () => events.onVisitors?.([...visitors].map(([id, { name, as }]) => ({ id, name, as })));
  const forget = (peer: string) => visitors.delete(peer) && ask();
  const refusal = (as: Part): Refusal => (as === 'player' ? 'full' : 'watched');
  const setSeen = (by: Role, seen: Seen) => {
    sees[by] = seen;
    post({ t: 'sees', by, seen }, spectator.peer);
  };

  const admit = (peer: string, { as, token, name }: Person & { as: Part }) => {
    const seat = seats[as];
    const again = seat.peer === peer;
    if (as === 'player' && !again) guestLetsGo();
    // One browser has one place, and a place has one person.
    for (const other of Object.values(seats)) if (other !== seat && other.peer === peer) other.peer = null;
    seat.peer = peer;
    seat.person = { token, name };
    visitors.delete(peer);
    for (const [id, visitor] of visitors) {
      if (visitor.as !== as) continue;
      visitors.delete(id);
      post({ t: 'refused', reason: refusal(as) }, id);
    }
    persist();
    if (as === 'player') {
      post({ t: 'welcome', role: otherRole(role), state }, peer);
      events.onStatus('playing');
    } else {
      post({ t: 'watch', host: role, state }, peer);
      for (const by of ROLES) post({ t: 'sees', by, seen: sees[by] }, peer);
    }
    introduce();
    ask();
  };

  const knock = (peer: string, message: Extract<Message, { t: 'in' }>) => {
    const as: Part = message.as === 'spectator' ? 'spectator' : 'player';
    const token = clean(message.token, 64);
    if (!token || declined.has(peer)) return;
    const visitor = { as, token, name: cleanName(message.name) || 'Someone' };
    const seat = seats[as];
    // Whoever was let in may always return, even while their old connection still looks alive.
    if (seat.person?.token === token) return admit(peer, visitor);
    if (seat.peer !== null) return post({ t: 'refused', reason: refusal(as) }, peer);
    if (!visitors.has(peer) && visitors.size >= VISITORS_MAX) return post({ t: 'refused', reason: 'declined' }, peer);
    visitors.set(peer, visitor);
    post({ t: 'asked' }, peer);
    ask();
  };

  const answerHello = async (peer: string, nonce: string) => {
    const people = [guest.person, spectator.person].filter((person) => person !== null);
    post({ t: 'host', proofs: await Promise.all(people.map(({ token }) => prove(token, nonce, peer))) }, peer);
  };

  transport.onMessage((raw, peer) => {
    const message = raw as Message;
    if (message?.t === 'hello') {
      if (message.v !== PROTOCOL) return post({ t: 'refused', reason: 'version' }, peer);
      void answerHello(peer, clean(message.nonce, 64));
    } else if (message?.t === 'in') knock(peer, message);
    else if (message?.t === 'relay' && peer === spectator.peer) {
      relayTo = peer;
      relay();
    } else if (peer !== guest.peer) return; // a spectator has nothing else to say
    else if (message?.t === 'say') {
      const text = cleanSay(message.text);
      if (!text || !canTalk(state.opening)) return;
      events.onSay?.(text);
      post({ t: 'said', by: otherRole(role), text }, spectator.peer);
    } else if (message?.t === 'intent') run(otherRole(role), message.intent);
    else if (message?.t === 'seen') setSeen(otherRole(role), cleanSeen(message.seen));
  });
  // The other player and the spectator could not connect, so their camera comes past here.
  transport.onQuick((numbers, peer) => {
    const arm = unpackArm(numbers);
    if (arm) {
      if (peer !== guest.peer || role === 'living') return;
      events.onArm?.(arm);
      if (spectator.peer !== null) transport.sendQuick(packArm(arm), spectator.peer);
      return;
    }
    if (peer === guest.peer && spectator.peer !== null && numbers[0] === ROLES.indexOf(otherRole(role))) transport.sendQuick(new Float32Array(numbers), spectator.peer);
  });
  transport.onLeave((peer) => {
    declined.delete(peer);
    forget(peer);
    if (peer === guest.peer) {
      guest.peer = null;
      guestLetsGo();
      setSeen(otherRole(role), {});
      introduce();
      events.onStatus('partner-left');
    } else if (peer === spectator.peer) {
      spectator.peer = null;
      introduce();
    }
  });

  events.onStatus('waiting');
  events.onState(state, true);
  persist();
  schedule();
  return {
    role,
    dispatch: (intent) => run(role, intent),
    sendPose: (pose) => void (spectator.peer !== null && transport.sendQuick(packPose(ROLES.indexOf(role), performance.now(), pose), spectator.peer)),
    sendArm(arm) {
      if (role !== 'living') return;
      for (const peer of [guest.peer, spectator.peer]) if (peer !== null) transport.sendQuick(packArm(arm), peer);
    },
    sendSeen: (seen) => setSeen(role, seen),
    setVoice: voice.setMine,
    say(raw) {
      const text = cleanSay(raw);
      if (!text || guest.peer === null || !canTalk(state.opening)) return '';
      post({ t: 'say', text }, guest.peer);
      post({ t: 'said', by: role, text }, spectator.peer);
      return text;
    },
    answer(id, yes) {
      const visitor = visitors.get(id);
      if (!visitor) return;
      if (yes) return admit(id, visitor);
      declined.add(id);
      forget(id);
      post({ t: 'refused', reason: 'declined' }, id);
    },
    close() {
      clearTimeout(timer);
      return transport.close();
    },
  };
}

export interface Newcomer extends Person {
  /** Let in before, so only a host that knows this token will do. */
  known: boolean;
}

/** Finds the host among everyone connected, and asks to come in. Used by the second player and the spectator. */
function findHost(transport: Transport, as: Part, me: Newcomer, events: Pick<SessionEvents, 'onStatus'>) {
  let { known } = me;
  /** Whoever we asked. Only from them does a welcome count. */
  let asked: string | null = null;
  let host: string | null = null;
  const nonces = new Map<string, string>();

  const hello = (peer: string) => {
    const nonce = crypto.randomUUID();
    nonces.set(peer, nonce);
    transport.send({ t: 'hello', v: PROTOCOL, nonce } satisfies Message, peer);
  };
  transport.onJoin(hello);
  transport.onLeave((peer) => {
    nonces.delete(peer);
    if (peer !== asked) return;
    asked = null;
    for (const other of nonces.keys()) hello(other); // the host may be here under a new id already
    if (host === null) events.onStatus('waiting');
  });
  /** True if this peer is the host and we may tell it who we are. */
  const trusted = async (peer: string, proofs: unknown) => {
    const nonce = nonces.get(peer);
    if (!nonce) return false;
    if (!known) return asked === null || asked === peer;
    // A host that vanished without a goodbye can still look connected, so a new one that proves itself takes over.
    return Array.isArray(proofs) && proofs.includes(await prove(me.token, nonce, await transport.self()));
  };
  return {
    get host() {
      return host;
    },
    /** Handles the messages both kinds of newcomer share. True if there is nothing left to do. */
    async handle(message: Message, peer: string): Promise<void> {
      if (message?.t === 'host') {
        if (!(await trusted(peer, message.proofs)) || !nonces.has(peer)) return;
        if (!known && asked !== null && asked !== peer) return; // somebody else was quicker
        asked = peer;
        transport.send({ t: 'in', token: me.token, name: me.name, as } satisfies Message, peer);
      } else if (message?.t === 'asked') {
        if (peer === asked && host === null) events.onStatus('asking');
      } else if (message?.t === 'refused' && host === null) {
        if (message.reason === 'version' ? asked !== null && peer !== asked : peer !== asked) return;
        events.onStatus(message.reason);
        void transport.close(); // or this tab could take the seat while the host reloads
      }
    },
    /** A welcome from this peer: is it one we were waiting for? */
    welcome(peer: string) {
      if (peer !== asked) return false;
      host = peer;
      known = true;
      return true;
    },
    /** True if it was the host who left. */
    left(peer: string) {
      if (peer !== host) return false;
      host = null;
      return true;
    },
  };
}

/** How long a spectator has to find a host that reloaded. */
const FORGET_MS = 10_000;

export function guestSession(transport: Transport, me: Newcomer, events: SessionEvents): Session {
  let role: Role | null = null;
  let talking = false;
  let watcher: Watcher | null = null;
  let forgetting: ReturnType<typeof setTimeout> | undefined;
  const door = findHost(transport, 'player', me, events);
  const voice = voiceLink(transport, (stream) => events.onVoice?.(stream));
  const introduce = () => {
    voice.talkTo(door.host, watcher?.peer);
    voice.hearFrom(door.host);
  };
  const setWatcher = (by: Watcher | null) => {
    watcher = by;
    introduce();
    events.onWatched?.(by && cleanName(by.name));
  };
  const here = new Set<string>();
  transport.onJoin((peer) => void here.add(peer));
  const post = (message: Message) => door.host !== null && transport.send(message, door.host);

  transport.onMessage((raw, peer) => {
    const message = raw as Message;
    if (message?.t === 'welcome') {
      if (!door.welcome(peer)) return;
      role = message.role;
      events.onStatus('playing');
      talking = canTalk(message.state.opening);
      events.onState(message.state, true);
      introduce();
    } else if (peer !== door.host) void door.handle(message, peer);
    else if (message?.t === 'state') {
      talking = canTalk(message.state.opening);
      events.onState(message.state, false);
    } else if (message?.t === 'say') {
      const text = cleanSay(message.text);
      if (text && talking) events.onSay?.(text);
    } else if (message?.t === 'watched') {
      clearTimeout(forgetting);
      // A host that just reloaded has not met the spectator again yet. They are still connected here and
      // still listening, so the sign stays and the voice is not taken back only to be sent again.
      if (!message.by && watcher && here.has(watcher.peer)) forgetting = setTimeout(() => setWatcher(null), FORGET_MS);
      else setWatcher(message.by);
    }
  });
  transport.onQuick((numbers, peer) => {
    const arm = unpackArm(numbers);
    if (arm && peer === door.host && role === 'kitchen') events.onArm?.(arm);
  });
  transport.onLeave((peer) => {
    here.delete(peer);
    if (peer === watcher?.peer) {
      clearTimeout(forgetting);
      setWatcher(null);
    }
    if (!door.left(peer)) return;
    introduce();
    events.onStatus('partner-left');
  });

  events.onStatus('waiting');
  return {
    get role() {
      return role;
    },
    dispatch: (intent) => post({ t: 'intent', intent }),
    sendPose(pose) {
      if (!watcher || !role) return;
      const numbers = packPose(ROLES.indexOf(role), performance.now(), pose);
      if (!transport.sendQuick(numbers, watcher.peer) && door.host !== null) transport.sendQuick(numbers, door.host);
    },
    sendArm: (arm) => void (role === 'living' && door.host !== null && transport.sendQuick(packArm(arm), door.host)),
    sendSeen: (seen) => post({ t: 'seen', seen }),
    setVoice: voice.setMine,
    say(raw) {
      const text = cleanSay(raw);
      if (!text || door.host === null || !talking) return '';
      post({ t: 'say', text });
      return text;
    },
    answer() {},
    close() {
      clearTimeout(forgetting);
      return transport.close();
    },
  };
}

export interface SpectatorEvents extends Pick<SessionEvents, 'onState' | 'onStatus'> {
  /** Which players are here, and the second one's name. */
  onCast(here: Record<Role, boolean>, names: Partial<Record<Role, string>>): void;
  /** `at` is that player's clock in milliseconds. */
  onPose(role: Role, at: number, pose: Pose): void;
  onArm(arm: ArmPose): void;
  onSeen(role: Role, seen: Seen): void;
  onVoice(role: Role, stream: MediaStream | null): void;
  /** This player is talking, but the voice cannot be brought here, not even through the host. */
  onVoiceLost(role: Role, lost: boolean): void;
  /** True if this player's voice is playing here but has been nothing but silence. */
  isSilent?(role: Role): boolean;
  onSaid(role: Role, text: string): void;
}

/** How long the second player's voice may take before the host is asked for it, and then before we say it is missing. */
const VOICE_CHECKS = 5;
const RELAY_CHECKS = 8;
const CHECK_MS = 1000;
/** Browsers keep a track muted until the first sound arrives over the network. */
const arrives = (stream: MediaStream | null | undefined) => !!stream?.getAudioTracks().some((track) => track.readyState === 'live' && !track.muted);

/** Someone who only watches and listens. Sends nothing after coming in, except to ask for a voice that is missing. */
export function spectatorSession(transport: Transport, me: Newcomer, events: SpectatorEvents): { close(): void | Promise<void> } {
  let hostRole: Role = 'living';
  let guest: string | null = null;
  let guestName = '';
  const door = findHost(transport, 'spectator', me, events);
  /** Kept after someone leaves, to know whose voice just stopped. */
  const roles = new Map<string, Role>();
  /** The second player's voice, straight from them and by way of the host. Once the host helps, that is the one to play. */
  let direct: MediaStream | null = null;
  let passed: MediaStream | null = null;
  let guestTalks = false;
  let asked = false;
  let lost = false;
  /** Checks in a row without that voice. */
  let missing = 0;
  const playGuest = () => events.onVoice(otherRole(hostRole), passed ?? direct);
  const setLost = (is: boolean) => {
    if (is !== lost) events.onVoiceLost(otherRole(hostRole), (lost = is));
  };
  const voice = voiceLink(transport, (stream, peer) => {
    const role = roles.get(peer)!;
    if (role === hostRole) return events.onVoice(role, stream);
    direct = stream;
    if (!passed) playGuest();
  });
  transport.onStream?.((stream, peer, passedOn) => {
    if (!passedOn || peer !== door.host || !asked) return;
    passed = stream;
    playGuest();
  });
  const forgetRelay = () => {
    asked = false;
    missing = 0;
    setLost(false);
    if (!passed) return;
    passed = null;
    playGuest();
  };
  const checking = setInterval(() => {
    if (!guestTalks) return;
    const fine = asked ? arrives(passed) : arrives(direct) && !events.isSilent?.(otherRole(hostRole));
    missing = fine ? 0 : missing + 1;
    if (!asked && missing >= VOICE_CHECKS && door.host !== null) {
      asked = true;
      missing = 0;
      transport.send({ t: 'relay' } satisfies Message, door.host);
    }
    if (asked) setLost(missing >= RELAY_CHECKS);
  }, CHECK_MS);
  const recast = () => {
    const other = otherRole(hostRole);
    if (door.host !== null) roles.set(door.host, hostRole);
    if (guest !== null) roles.set(guest, other);
    voice.hearFrom(door.host, guest);
    events.onCast({ [hostRole]: door.host !== null, [other]: guest !== null } as Record<Role, boolean>, { [other]: guestName });
  };

  transport.onMessage((raw, peer) => {
    const message = raw as Message;
    if (message?.t === 'watch') {
      if (!door.welcome(peer)) return;
      hostRole = message.host;
      events.onStatus('playing');
      events.onState(message.state, true);
      recast();
    } else if (peer !== door.host) void door.handle(message, peer);
    else if (message?.t === 'state') events.onState(message.state, false);
    else if (message?.t === 'cast') {
      if (message.guest !== guest || !message.talks) forgetRelay();
      guestTalks = message.talks;
      guest = message.guest;
      guestName = cleanName(message.name);
      recast();
    } else if (message?.t === 'said') events.onSaid(message.by, cleanSay(message.text));
    else if (message?.t === 'sees') events.onSeen(message.by, cleanSeen(message.seen));
  });
  transport.onQuick((numbers, peer) => {
    const arm = unpackArm(numbers);
    if (arm && peer === door.host) return events.onArm(arm);
    const news = unpackPose(numbers);
    if (!news || door.host === null || (peer !== door.host && peer !== guest)) return;
    // The host may pass on the other player's camera, but nobody else may speak for another.
    const role = peer === door.host ? ROLES[news.role] : roles.get(peer);
    if (role) events.onPose(role, news.at, news.pose);
  });
  transport.onLeave((peer) => {
    if (!door.left(peer)) return;
    guest = null;
    guestTalks = false;
    forgetRelay();
    recast();
    events.onStatus('partner-left');
  });

  events.onStatus('waiting');
  return {
    close() {
      clearInterval(checking);
      return transport.close();
    },
  };
}

export const newHostSave = (role: Role, seed: number, skipOpening = false): HostSave => ({
  v: PROTOCOL,
  role,
  state: (skipOpening ? skippedState : initialState)(seed),
  guest: null,
  spectator: null,
  log: [],
});
