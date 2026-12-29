import { usingTouch } from '../scene/touch';
import { PROTOCOL, guestSession, hostSession, newHostSave, type HostSave, type Session, type SessionEvents, type Status } from '../core/session';
import type { GameState, Role } from '../core/types';
import { loopbackPair, type Transport } from '../net/transport';
import { FRIDGE_HINT } from '../puzzles/breakers';
import { OPENING_HINTS } from '../puzzles/opening';
import { createScene } from '../scene';
import type { Scene } from '../scene/api';
import { createRadio } from './radio';

const POSE_INTERVAL_MS = 100;
/** How long a tin stays shut before the player is offered a hint. A guess until people have played it. */
const OPENING_HINT_MS = 3 * 60_000;
/** No look-alike characters, because people read these out loud. 32^8 rooms, so they cannot be guessed. */
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789x';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => ALPHABET[n % 32]).join('');
const cleanCode = (text: string) => (text.split('#').pop() ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

/** Per-tab, so two tabs can be two players and a reload keeps its seat. */
const store = {
  get<T>(key: string): T | null {
    try {
      return JSON.parse(sessionStorage.getItem(key) ?? 'null') as T | null;
    } catch {
      return null;
    }
  },
  set(key: string, value: unknown) {
    try {
      sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage blocked: the game still works, it just won't survive a reload */
    }
  },
};

/** Tiny element helper. Text only, never HTML. */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: (Node | string)[]) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

export function startApp(app: HTMLElement) {
  const solo = new URLSearchParams(location.search).has('solo');
  const code = cleanCode(location.hash);
  if (solo) playSolo(app);
  else if (code) void playOnline(app, code);
  else showLobby(app);
  window.addEventListener('hashchange', () => location.reload());
}

/** `?skip` starts at the breakers. */
const skipping = () => new URLSearchParams(location.search).has('skip');

function showLobby(app: HTMLElement) {
  const create = (role: Role) => {
    const code = newCode();
    store.set(`host:${code}`, newHostSave(role, skipping()));
    location.hash = code; // the hashchange reload starts the game
  };
  const input = el('input', { name: 'code', placeholder: 'Code or link', autocomplete: 'off', required: true });
  input.setAttribute('aria-label', 'Room code or link');
  const join = el('form', {}, input, el('button', { type: 'submit' }, 'Join'));
  join.onsubmit = (event) => {
    event.preventDefault();
    const code = cleanCode(input.value);
    if (code) location.hash = code;
  };
  app.replaceChildren(
    el(
      'main',
      { className: 'lobby' },
      el('h1', {}, 'Knock Knock'),
      el('p', {}, "Two players, two rooms, one cabin. Don't call each other. You'll find a way to talk once you're inside."),
      el('button', { type: 'button', onclick: () => create('kitchen') }, 'Start in the kitchen'),
      el('button', { type: 'button', onclick: () => create('living') }, 'Start in the living room'),
      join,
      el('a', { href: '?solo' }, 'Play both rooms by yourself'),
      skipping() ? el('a', { href: './' }, 'Start from the beginning') : el('a', { href: '?skip' }, 'Start at the breakers instead'),
    ),
  );
}

const hintName = () => (usingTouch() ? 'Hint' : 'Hint (H)');

/** One player's screen: a scene, a status bar and the session joining them. */
function mountPlayer(parent: HTMLElement, roomCode: string | null) {
  const stage = el('div', { className: 'stage' });
  const bar = el('div', { className: 'status', hidden: true });
  bar.setAttribute('role', 'status');
  const hint = el('button', { type: 'button', className: 'hint', hidden: true }, hintName());
  let openingHint = 0;
  hint.onclick = () => {
    if (tinShut) {
      hint.textContent = `${OPENING_HINTS[openingHint]}${openingHint + 1 < OPENING_HINTS.length ? usingTouch() ? ' (tap for more)' : ' (H for more)' : ''}`;
      openingHint = Math.min(openingHint + 1, OPENING_HINTS.length - 1);
    } else hint.textContent = FRIDGE_HINT;
  };
  const game = el('div', { className: 'game' }, stage, bar, hint);
  parent.append(game);
  /** This player's tin is still locked. */
  let tinShut = true;
  let tinHintDue = false;
  const radio = createRadio(game, () => session, roomCode === null);

  let scene: Scene | null = null;
  let session: Session | null = null;

  const say = (...content: (Node | string)[]) => {
    bar.replaceChildren(...content);
    bar.hidden = content.length === 0;
  };
  const invite = () => {
    const copy = el('button', { type: 'button' }, 'Copy invite link');
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(location.href);
        copy.textContent = 'Copied';
      } catch {
        prompt('Copy this link', location.href);
      }
    };
    return copy;
  };
  /** Only the host has the log, so only the host is offered it. */
  let save: HostSave | null = null;
  const showSolved = () => {
    const first = save?.log[0];
    const won = save?.log.find((entry) => entry.did === 'knob LIT');
    if (!first || !won) return;
    const seconds = Math.round((won.at - first.at) / 1000);
    const copy = el('button', { type: 'button' }, 'Copy play log');
    copy.onclick = async () => {
      const text = save!.log
        .map((e) => `${((e.at - first.at) / 1000).toFixed(1)}s  ${e.by}  ${e.did}  main=${e.main ? 'up' : 'down'} load=${e.load} trips=${e.trips}`)
        .join('\n');
      try {
        await navigator.clipboard.writeText(text);
        copy.textContent = 'Copied';
      } catch {
        console.log(text);
        copy.textContent = 'See the browser console';
      }
    };
    const close = el('button', { type: 'button' }, 'Close');
    close.onclick = () => say();
    say(`Solved in ${Math.floor(seconds / 60)} min ${seconds % 60} s.`, copy, close);
  };
  let hintTimer: number | undefined;
  const show = (status: Status) => {
    radio.setConnected(status === 'playing');
    if (status === 'playing') {
      say();
      hintTimer ??= window.setTimeout(() => {
        tinHintDue = true;
        if (tinShut) hint.hidden = false;
      }, OPENING_HINT_MS);
    }
    else if (status === 'waiting') say(`Waiting for the other player. Room ${roomCode}`, invite());
    else if (status === 'partner-left') say('The other player lost connection. They can rejoin with the same link.', invite());
    else if (status === 'full') say('This room already has two players.', el('a', { href: './' }, 'Start a new one'));
    else say('The two of you have different versions of the game. Both of you, please reload.');
  };

  const events: SessionEvents = {
    onStatus: show,
    onState(state: GameState, initial: boolean) {
      const role = session?.role ?? pendingRole;
      if (!role) return;
      scene ??= createScene(stage, { role, onIntent: (intent) => session?.dispatch(intent) });
      scene.applyState(state, { initial });
      const shut = !state.opening.open[role];
      if (shut !== tinShut) hint.textContent = hintName();
      tinShut = shut;
      hint.hidden = shut ? !tinHintDue : role !== 'kitchen' || !state.breakers.fridgeHint;
      radio.apply(state.opening, role);
      if (state.breakers.solved && !wasSolved && !initial) showSolved();
      wasSolved = state.breakers.solved;
    },
    onPose: (pose) => scene?.setRemotePlayer(pose),
    onVoice: (stream) => radio.setVoice(stream),
    onSay: (text) => radio.heard(text),
  };
  let pendingRole: Role | null = null;
  let wasSolved = false;

  // A key as well, because a first-person scene captures the mouse.
  window.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() === 'h' && !(event.target instanceof HTMLInputElement) && !hint.hidden) hint.click();
  });

  const timer = setInterval(() => scene && session?.sendPose(scene.getPose()), POSE_INTERVAL_MS);
  window.addEventListener('pagehide', () => {
    clearInterval(timer);
    radio.close();
    session?.close();
  });

  return {
    say,
    host(transport: Transport, from: HostSave, onSave?: (save: HostSave) => void) {
      pendingRole = from.role;
      session = hostSession(transport, from, {
        ...events,
        onSave(next) {
          save = next;
          onSave?.(next);
        },
      });
    },
    join(transport: Transport, token: string) {
      session = guestSession(transport, token, events);
    },
  };
}

async function playOnline(app: HTMLElement, code: string) {
  app.replaceChildren();
  const player = mountPlayer(app, code);
  player.say('Connecting...');
  const { trysteroTransport } = await import('../net/trystero');
  const transport = trysteroTransport(code);
  transport.onError((error) => {
    if (error.kind === 'no-relay')
      player.say('Could not reach the internet services that introduce players. Check your connection, then reload.');
    else if (error.kind === 'no-route')
      player.say('Found the other player, but your two networks will not connect directly. Try a phone hotspot on one side.');
    else console.warn(error.message);
  });

  const hostKey = `host:${code}`;
  const save = store.get<HostSave>(hostKey);
  // After an update an old save can't be read, but the room and the chosen side still stand.
  if (save) player.host(transport, save.v === PROTOCOL ? save : newHostSave(save.role, skipping()), (next) => store.set(hostKey, next));
  else {
    const token = store.get<string>('token') ?? crypto.randomUUID();
    store.set('token', token);
    player.join(transport, token);
  }
}

function playSolo(app: HTMLElement) {
  const board = el('div', { className: 'solo' });
  app.replaceChildren(board);
  const [a, b] = loopbackPair();
  mountPlayer(board, null).host(a, newHostSave('living', skipping()));
  mountPlayer(board, null).join(b, 'solo');
}
