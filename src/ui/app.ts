import { PROTOCOL, guestSession, hostSession, newHostSave, type HostSave, type Session, type SessionEvents, type Status } from '../core/session';
import type { GameState, Role } from '../core/types';
import { finished } from '../core/hints';
import { newSeed } from '../core/random';
import { openMicrophone } from '../net/microphone';
import { loopbackPair, type Transport, type TransportError } from '../net/transport';
import { createScene } from '../scene';
import type { Scene } from '../scene/api';
import { glow } from './glow';
import { createHints } from './hints';
import { createRadio } from './radio';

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

const words = (tag: 'p' | 'h1' | 'h2', className: string, text: string) => glow(el(tag, { className }), text);
const act = (text: string, onclick?: (this: HTMLButtonElement) => void) => el('button', { type: 'button', className: 'act soft', onclick }, text);
const hearth = () => {
  const node = el('div', { className: 'hearth' });
  node.setAttribute('aria-hidden', 'true');
  return node;
};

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

/** Every new game gets its own answers. `?seed=` replays a known game, for tests and bug reports. */
function chosenSeed() {
  const asked = new URLSearchParams(location.search).get('seed');
  return asked && /^\d{1,10}$/.test(asked) ? Number(asked) >>> 0 : newSeed();
}

function showLobby(app: HTMLElement) {
  const create = (role: Role) => {
    const code = newCode();
    store.set(`host:${code}`, newHostSave(role, chosenSeed(), skipping()));
    location.hash = code; // the hashchange reload starts the game
  };
  const input = el('input', { name: 'code', className: 'line', placeholder: 'Join with a code', autocomplete: 'off', autocapitalize: 'none', spellcheck: false, required: true });
  input.setAttribute('aria-label', 'Room code or link');
  const join = el('form', {}, input, el('button', { type: 'submit' }, 'Join'));
  join.onsubmit = (event) => {
    event.preventDefault();
    const code = cleanCode(input.value);
    if (code) location.hash = code;
  };
  const room = (name: string, role: Role) => {
    const button = act(`The ${name}`, () => create(role));
    button.setAttribute('aria-label', `Start in the ${name}`);
    return button;
  };
  app.replaceChildren(
    el(
      'div',
      { className: 'lobby' },
      hearth(),
      el(
        'main',
        {},
        el(
          'div',
          {},
          words('h1', '', 'Knock Knock'),
          words('p', 'lede', "Two rooms, one cabin. Don't call each other. You'll find a way to talk once you're inside."),
          el('div', { className: 'rooms' }, room('kitchen', 'kitchen'), room('living room', 'living')),
        ),
        el(
          'div',
          { className: 'foot soft' },
          join,
          el('div', {}, skipping() ? el('a', { href: './' }, 'Start from the beginning') : el('a', { href: '?skip' }, 'Start at the breakers'), el('a', { href: '?solo' }, 'Play both rooms alone')),
        ),
      ),
    ),
  );
}

/** The cake rises, or the paper falls, before any words come over it. */
const MOMENT_MS = 8000;

/** One player's screen: a scene, a status bar and the session joining them. */
function mountPlayer(parent: HTMLElement, roomCode: string | null) {
  const stage = el('div', { className: 'stage' });
  const bar = el('div', { className: 'status', hidden: true });
  bar.setAttribute('role', 'status');
  const hud = el('div', { className: 'hud' });
  const game = el('div', { className: 'game' }, stage, hud, hearth(), el('div', { className: 'dusk' }), bar);
  parent.append(game);
  const radio = createRadio(game, hud, () => session, roomCode === null, (muted) => scene?.setMuted?.(muted));
  const hints = createHints(game, hud, (type) => session?.dispatch({ type }));

  let scene: Scene | null = null;
  let session: Session | null = null;

  /** A message over the dark, or none. The old words stay in place while they drift off. */
  const say = (...content: (Node | string)[]) => {
    if (content.length) bar.replaceChildren(...content.map((part) => (typeof part === 'string' ? words('p', '', part) : part)));
    bar.hidden = content.length === 0;
    game.classList.toggle('away', content.length > 0);
    game.classList.remove('over');
  };
  const copying = (label: string, text: () => string, failed: (button: HTMLButtonElement, text: string) => void) =>
    act(label, async function () {
      try {
        await navigator.clipboard.writeText(text());
        this.textContent = 'Copied';
      } catch {
        failed(this, text());
      }
    });
  const invite = () => copying('Copy invite link', () => location.href, (_, link) => void prompt('Copy this link', link));
  const code = () => words('p', 'big', (roomCode ?? '').replace(/(.{4})(?=.)/, '$1 '));
  /** Only the host has the log, so only the host is offered it. */
  let save: HostSave | null = null;
  /** When this player first saw both of them here, for the one who has no log. */
  const beganKey = `began:${roomCode}`;
  let closed = false;
  const showEnding = () => {
    const first = save?.log[0];
    const won = save?.log.at(-1); // called the moment it is won
    const began = store.get<number>(beganKey);
    const minutes = Math.round((first && won ? won.at - first.at : began ? Date.now() - began : 0) / 60_000);
    const log = () =>
      [
        `game ${save!.state.seed}`,
        ...save!.log.map((e) => `${((e.at - first!.at) / 1000).toFixed(1)}s  ${e.by}  ${e.did}  main=${e.main ? 'up' : 'down'} load=${e.load} trips=${e.trips}`),
      ].join('\n');
    const actions = el('div', { className: 'acts' }, act('Play again', () => (location.href = roomCode === null ? './?solo' : './')));
    if (first)
      actions.append(
        copying('Copy play log', log, (button, text) => {
          console.log(text);
          button.textContent = 'See the browser console';
        }),
      );
    actions.append(act('Stay in the cabin', () => say()));
    const time = `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
    const reveal = () => {
      if (closed) return;
      if (stage.querySelector('.reading')) return void setTimeout(reveal, 1000); // let them look at the photo
      if (document.pointerLockElement) document.exitPointerLock();
      say(words('h2', 'big', 'Happy birthday'), `Baked together${minutes ? ` in ${time}` : ''}`, actions);
      game.classList.replace('away', 'over'); // the room itself goes dark, not the start page's fire
    };
    setTimeout(reveal, MOMENT_MS);
  };
  let playing = false;
  const show = (status: Status) => {
    playing = status === 'playing';
    radio.setConnected(status === 'playing');
    if (status === 'playing') {
      say();
      if (!store.get(beganKey)) store.set(beganKey, Date.now());
    } else if (status === 'waiting') say('Waiting for the other player', code(), invite());
    else if (status === 'partner-left') say('The other player lost connection. They can rejoin with the same link.', code(), invite());
    else if (status === 'full') say('This room already has two players.', el('a', { href: './', className: 'act soft' }, 'Start a new one'));
    else say('The two of you have different versions of the game. Both of you, please reload.');
  };

  const events: SessionEvents = {
    onStatus: show,
    onState(state: GameState, initial: boolean) {
      const role = session?.role ?? pendingRole;
      if (!role) return;
      scene ??= createScene(stage, { role, onIntent: (intent) => session?.dispatch(intent), onToggleMute: () => radio.toggleMute(), controls: hud });
      scene.applyState(state, { initial });
      hints.apply(state.hints, role, initial);
      radio.apply(state.opening, role);
      if (finished(state) && !wasSolved && !initial) showEnding();
      wasSolved = finished(state);
    },
    onPose: (pose) => scene?.setRemotePlayer(pose),
    onVoice: (stream) => radio.setVoice(stream),
    onSay: (text) => radio.heard(text),
  };
  let pendingRole: Role | null = null;
  let wasSolved = false;

  // Nobody sends poses yet: the players can't see each other, and a relay's free allowance is small.
  window.addEventListener('pagehide', () => {
    closed = true;
    radio.close();
    hints.close();
    session?.close();
  });

  return {
    say,
    get playing() {
      return playing;
    },
    /** The game state and the scene stay; only the connection goes. */
    disconnect: () => session?.close(),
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
  player.say('Connecting');
  const { trysteroTransport } = await import('../net/trystero');

  const hostKey = `host:${code}`;
  let save = store.get<HostSave>(hostKey);
  // After an update an old save can't be read, but the room and the chosen side still stand.
  if (save && save.v !== PROTOCOL) save = newHostSave(save.role, chosenSeed(), skipping());
  const token = store.get<string>('token') ?? crypto.randomUUID();
  if (!save) store.set('token', token);

  const connect = () => {
    const transport = trysteroTransport(code);
    transport.onError((error) => {
      if (player.playing) return; // someone else's trouble, such as a third person who can't get in
      if (error.kind === 'no-relay')
        player.say('Could not reach the internet services that introduce players. Check your connection, then reload.');
      else if (error.kind === 'no-route') player.say(...explainNoRoute(error, retry));
      else console.warn(error.message);
    });
    if (save)
      player.host(transport, save, (next) => {
        save = next;
        store.set(hostKey, next);
      });
    else player.join(transport, token);
  };
  /** With `microphone`, browsers stop hiding this device's local address, which gets past many home routers. */
  const retry = async (microphone: boolean) => {
    const mic = microphone ? await openMicrophone() : null;
    player.say('Trying again');
    await player.disconnect();
    connect();
    if (!(mic instanceof MediaStream)) return;
    // Safari hides the address again once the microphone is off, so hold it until they are connected.
    const release = setInterval(() => {
      if (!player.playing) return;
      clearInterval(release);
      mic.getTracks().forEach((track) => track.stop());
    }, 1000);
  };
  connect();
}

/** What went wrong and what to do about it, most useful step first. */
function explainNoRoute({ network, details }: TransportError, retry: (microphone: boolean) => Promise<void>): (Node | string)[] {
  const button = (text: string, microphone: boolean) =>
    act(text, function () {
      this.disabled = true;
      void retry(microphone);
    });
  const why =
    network === 'same'
      ? "You seem to be on the same Wi-Fi, but your devices can't reach each other. If either one uses a VPN, turn it off. If not, allowing the microphone often fixes it. The game asks for it later anyway."
      : `Your ${network === 'different' ? 'two networks block' : 'network may block'} a direct connection. If either device uses a VPN, turn it off. If not, put both on the same Wi-Fi or phone hotspot.`;
  const actions = network === 'different' ? [button('Try again', false)] : [button('Allow microphone and try again', true), button('Just try again', false)];
  return [
    words('h2', 'title', "You found each other, but can't connect"),
    why,
    el('div', { className: 'acts' }, ...actions),
    el('p', { className: 'small soft' }, 'Also worth trying: turn off iCloud Private Relay, and avoid guest Wi-Fi, which often keeps devices apart.'),
    el('details', { className: 'small soft' }, el('summary', {}, 'Details for a bug report'), details ?? 'none'),
  ];
}

function playSolo(app: HTMLElement) {
  const board = el('div', { className: 'solo' });
  app.replaceChildren(board);
  const [a, b] = loopbackPair();
  mountPlayer(board, null).host(a, newHostSave('living', chosenSeed(), skipping()));
  mountPlayer(board, null).join(b, 'solo');
}
