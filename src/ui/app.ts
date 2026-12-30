import { adminParam, isAdmin, relayOnly, setRelayOnly, tryPassword } from '../admin';
import { POSE_IDLE_MS, POSE_MS } from '../core/pose';
import { NAME_MAX, PROTOCOL, cleanName, guestSession, hostSession, newHostSave, type HostSave, type Newcomer, type Part, type Session, type SessionEvents, type Status } from '../core/session';
import type { GameState, Pose, Role, Seen } from '../core/types';
import { finished, follow } from '../core/hints';
import { isStep, stateAt, stepOf, type Step } from '../core/jump';
import { newSeed } from '../core/random';
import { openMicrophone } from '../net/microphone';
import { tryRelay, type Verdict } from '../net/relay';
import { loopbackPair, type Transport, type TransportError } from '../net/transport';
import { createScene } from '../scene';
import type { Scene } from '../scene/api';
import { createDoor, createWatchedSign } from './door';
import { createHints } from './hints';
import { act, el, hearth, notice, store, words } from './page';
import { createFinale } from './finale';
import { createRadio } from './radio';
import { createSteps } from './steps';
import { mountSpectator } from './watch';

/** No look-alike characters, because people read these out loud. 32^8 rooms, so they cannot be guessed. */
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789x';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => ALPHABET[n % 32]).join('');
const cleanCode = (text: string) => (text.split('#').pop() ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

export function startApp(app: HTMLElement) {
  const code = cleanCode(location.hash);
  if (wantsSolo()) playSolo(app);
  else if (code) void playOnline(app, code);
  else showLobby(app);
  window.addEventListener('hashchange', () => location.reload());
}

// The testing switches. They do nothing until the password is typed: see src/admin.ts.
const wantsSolo = () => adminParam('solo') !== null;

/** `?skip` starts at the breakers. */
const skipping = () => adminParam('skip') !== null;

/** Every new game gets its own answers. `?seed=` replays a known game, for tests and bug reports. */
function chosenSeed() {
  const asked = adminParam('seed');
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
  const tools = el('div');
  const showTools = () =>
    tools.replaceChildren(
      skipping() ? el('a', { href: './' }, 'Start from the beginning') : el('a', { href: '?skip' }, 'Start at the breakers'),
      el('a', { href: '?solo' }, 'Play both rooms alone'),
      el('a', { href: 'voices.html' }, 'Radio voices'),
      ...relaySwitch(),
    );
  if (isAdmin()) showTools();
  input.oninput = () => {
    if (!tryPassword(input.value)) return;
    input.value = '';
    if (wantsSolo()) playSolo(app);
    else showTools();
  };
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
          tools,
        ),
      ),
    ),
  );
}

const VERDICTS: Record<Verdict, string> = {
  works: 'The relay works. This tab connects only through it.',
  refused: 'The relay answered, but refused the login.',
  'no answer': 'No answer from the relay.',
  'not set up': 'This copy of the game has no relay login.',
};

/** Forces the relay for this tab, and says at once whether the relay works. One player with it on is enough. */
function relaySwitch() {
  const verdict = el('p', { className: 'verdict', hidden: true });
  verdict.setAttribute('role', 'status');
  let latest = 0;
  const show = async () => {
    const mine = ++latest;
    const on = relayOnly();
    button.textContent = on ? 'Stop forcing the relay' : 'Force the relay';
    verdict.hidden = !on;
    if (!on) return;
    verdict.textContent = 'Trying the relay';
    const result = await tryRelay().catch((): Verdict => 'no answer');
    if (mine === latest) verdict.textContent = VERDICTS[result];
  };
  const button = el('button', { type: 'button', onclick: () => (setRelayOnly(!relayOnly()), void show()) });
  void show();
  return [button, verdict];
}

/** One player's screen: a scene, a status bar and the session joining them. */
function mountPlayer(parent: HTMLElement, roomCode: string | null, onStatus?: (status: Status) => void, onWatchInstead?: () => void) {
  const stage = el('div', { className: 'stage' });
  const hud = el('div', { className: 'hud' });
  const game = el('div', { className: 'game' }, stage, hud);
  /** A message over the dark, or none. */
  const say = notice(game);
  parent.append(game);
  const radio = createRadio(game, hud, () => session, roomCode === null, (muted) => scene?.setMuted?.(muted));
  const hints = createHints(game, hud, (type) => session?.dispatch({ type }));

  const door = createDoor(game, (id, yes) => session?.answer(id, yes));
  const showWatched = createWatchedSign(game);

  let scene: Scene | null = null;
  let finale: ReturnType<typeof createFinale> | null = null;
  let session: Session | null = null;

  /** Only while someone watches: this player's camera, and whatever else only this screen knows. */
  let reporting = 0;
  const report = (on: boolean) => {
    clearInterval(reporting);
    if (!on) return;
    let last: { key: string; at: number } | null = null;
    let seen: Seen | undefined;
    reporting = window.setInterval(() => {
      if (!scene || !session) return;
      const pose: Pose = scene.getPose();
      const key = JSON.stringify(pose);
      const now = performance.now();
      if (key !== last?.key || now - last.at >= POSE_IDLE_MS) {
        last = { key, at: now };
        session.sendPose(pose);
      }
      const next = scene.getSeen?.();
      if (next && next !== seen) session.sendSeen((seen = next));
    }, POSE_MS);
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
  const invite = () => copying('Copy invite link', () => location.origin + location.pathname + location.hash, (_, link) => void prompt('Copy this link', link));
  const code = () => words('p', 'big', (roomCode ?? '').replace(/(.{4})(?=.)/, '$1 '));
  /** Only the host has the log. */
  let save: HostSave | null = null;
  /** When this player first saw both of them here, for the one who has no log. */
  const beganKey = `began:${roomCode}`;
  let closed = false;
  const showEnding = (state: GameState) => {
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
    if (first && isAdmin())
      actions.append(
        copying('Copy play log', log, (button, text) => {
          console.log(text);
          button.textContent = 'See the browser console';
        }),
      );
    actions.append(act('Stay in the cabin', () => {
      finale?.end();
      say();
    }));
    const time = `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
    const reveal = () => {
      if (closed) return;
      say(words('h2', 'big', 'Happy birthday'), `Baked together${minutes ? ` in ${time}` : ''}`, actions);
      game.classList.replace('away', 'over'); // the room itself goes dark, not the start page's fire
    };
    void (finale?.play(state) ?? Promise.resolve()).then(reveal);
  };
  const show = (status: Status) => {
    onStatus?.(status);
    radio.setConnected(status === 'playing');
    if (status === 'playing') {
      say();
      if (!store.get(beganKey)) store.set(beganKey, Date.now());
    } else if (status === 'waiting') say('Waiting for the other player', code(), invite(), el('p', { className: 'small soft' }, 'You decide who comes in.'));
    else if (status === 'partner-left') say('The other player lost connection. They can rejoin with the same link.', code(), invite());
    else if (status === 'asking') say('Waiting for them to let you in');
    else if (status === 'declined') say("They can't have you in right now.", act('Ask again', () => location.reload()));
    else if (status === 'full')
      say('This room already has two players.', el('div', { className: 'acts' }, ...(isAdmin() ? [act('Watch instead', () => onWatchInstead?.())] : []), el('a', { href: './', className: 'act soft' }, 'Start a new one')));
    else say('The two of you have different versions of the game. Both of you, please reload.');
  };

  const events: SessionEvents = {
    onStatus: show,
    onState(state: GameState, initial: boolean) {
      const role = session?.role ?? pendingRole;
      if (!role) return;
      scene ??= createScene(stage, { role, onIntent: (intent) => session?.dispatch(intent), onToggleMute: () => radio.toggleMute(), onArm: (arm) => session?.sendArm(arm), controls: hud, alone: roomCode === null });
      finale ??= createFinale(game, role, () => scene, roomCode === null);
      scene.applyState(state, { initial });
      hints.apply(state.hints, role, initial);
      radio.apply(state.opening, role);
      if (finished(state) && !wasSolved && !initial) showEnding(state);
      else if (state.ending.lit && !finished(state)) finale?.prepare(state);
      wasSolved = finished(state);
    },
    onVoice: (stream) => radio.setVoice(stream),
    onSay: (text) => radio.heard(text),
    onArm: (arm) => scene?.setArm?.(arm),
    onVisitors: door.set,
    onWatched(name) {
      showWatched(name);
      report(name !== null);
    },
  };
  let pendingRole: Role | null = null;
  let wasSolved = false;

  const close = () => {
    window.removeEventListener('pagehide', close);
    closed = true;
    finale?.end();
    radio.close();
    hints.close();
    door.close();
    report(false);
    session?.close();
  };
  window.addEventListener('pagehide', close);

  return {
    say,
    /** The game state and the scene stay; only the connection goes. */
    disconnect: () => session?.close(),
    /** Takes this player off the page for good. */
    close() {
      close();
      scene?.dispose();
      game.remove();
    },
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
    join(transport: Transport, me: Newcomer) {
      session = guestSession(transport, me, events);
    },
  };
}

/** Someone who opened a link: who they are and what they came for. */
type Seat = Newcomer & { as: Part };

function askName(app: HTMLElement, done: (name: string, as: Part) => void) {
  const input = el('input', { name: 'name', className: 'line', placeholder: 'Your name', autocomplete: 'nickname', maxLength: NAME_MAX, value: store.get<string>('name') ?? '' });
  input.setAttribute('aria-label', 'Your name');
  const enter = (as: Part) => {
    const name = cleanName(input.value);
    if (!name) return input.focus();
    store.set('name', name);
    done(name, as);
  };
  const justWatch = act('Just watch', () => enter('spectator'));
  justWatch.hidden = !isAdmin();
  input.oninput = () => {
    if (!tryPassword(input.value)) return;
    input.value = '';
    justWatch.hidden = false;
  };
  const form = el(
    'form',
    { className: 'who' },
    input,
    el('div', { className: 'rooms' }, el('button', { type: 'submit', className: 'act soft' }, 'Come in and play'), justWatch),
  );
  form.onsubmit = (event) => {
    event.preventDefault();
    enter('player');
  };
  app.replaceChildren(
    el(
      'div',
      { className: 'lobby' },
      hearth(),
      el('main', {}, el('div', {}, words('h1', '', 'Knock Knock'), words('p', 'lede', "You've been invited to a cabin. Who should we say is at the door?"), form)),
    ),
  );
  input.focus();
}

async function playOnline(app: HTMLElement, code: string) {
  const hostKey = `host:${code}`;
  const seatKey = `seat:${code}`;
  let save = store.get<HostSave>(hostKey);
  // After an update an old save can't be read, but the room, the chosen side and the people in it still stand.
  if (save && save.v !== PROTOCOL) save = { ...newHostSave(save.role, chosenSeed(), skipping()), guest: save.guest ?? null, spectator: save.spectator ?? null };
  let seat = store.get<Seat>(seatKey);
  if (!save && !seat)
    seat = await new Promise<Seat>((resolve) => askName(app, (name, as) => resolve({ token: crypto.randomUUID(), name, as, known: false })));

  app.replaceChildren();
  let status: Status = 'waiting';
  const onStatus = (next: Status) => {
    status = next;
    if (!seat) return;
    if (next === 'playing') store.set(seatKey, (seat = { ...seat, known: true }));
    if (next === 'full' || next === 'watched') store.set(seatKey, null);
  };
  const watchInstead = () => {
    store.set(seatKey, { ...seat!, token: crypto.randomUUID(), as: 'spectator', known: false } satisfies Seat);
    location.reload();
  };
  const spectator = seat?.as === 'spectator' ? mountSpectator(app, onStatus) : null;
  const player = spectator ? null : mountPlayer(app, code, onStatus, watchInstead);
  const screen = (spectator ?? player)!;
  screen.say('Connecting');
  if (seat) store.set(seatKey, seat);
  const { trysteroTransport } = await import('../net/trystero');

  const connect = () => {
    const transport = trysteroTransport(code);
    transport.onError((error) => {
      if (status === 'playing' || status === 'asking') return; // someone else's trouble, such as a third person who can't get in
      if (error.kind === 'no-relay')
        screen.say('Could not reach the internet services that introduce players. Check your connection, then reload.');
      else if (error.kind === 'no-route') screen.say(...explainNoRoute(error, retry));
      else console.warn(error.message);
    });
    if (save)
      player!.host(transport, save, (next) => {
        save = next;
        store.set(hostKey, next);
      });
    else (spectator ?? player!).join(transport, seat!);
  };
  /** With `microphone`, browsers stop hiding this device's local address, which gets past many home routers. */
  const retry = async (microphone: boolean) => {
    const mic = microphone ? await openMicrophone() : null;
    screen.say('Trying again');
    await screen.disconnect();
    connect();
    if (!(mic instanceof MediaStream)) return;
    // Safari hides the address again once the microphone is off, so hold it until they are connected.
    const release = setInterval(() => {
      if (status !== 'playing') return;
      clearInterval(release);
      mic.getTracks().forEach((track) => track.stop());
    }, 1000);
  };
  connect();
}

/** What went wrong and what to do about it, most useful step first. */
function explainNoRoute({ network, details }: TransportError, retry: (microphone: boolean) => Promise<void>): (Node | string)[] {
  if (relayOnly())
    return [
      words('h2', 'title', "The relay didn't connect you"),
      'This tab is set to connect only through the relay.',
      el('div', { className: 'acts' }, act('Try again', () => void retry(false)), act('Stop forcing the relay', () => (setRelayOnly(false), void retry(false)))),
      el('details', { className: 'small soft' }, el('summary', {}, 'Details for a bug report'), details ?? 'none'),
    ];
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

/** Both rooms on one screen, with a list to jump between the steps of the level. `&at=` opens at a step. */
function playSolo(app: HTMLElement) {
  const board = el('div', { className: 'solo' });
  const seed = chosenSeed();
  const asked = adminParam('at');
  let players: ReturnType<typeof mountPlayer>[] = [];
  const steps = createSteps((step) => open(step));

  /** Both rooms are built again, because a room never has to undo a solved puzzle in play. */
  const open = (step: Step) => {
    for (const player of players) player.close();
    board.replaceChildren();
    const [a, b] = loopbackPair();
    const me = { token: 'solo', name: '' };
    const host = mountPlayer(board, null);
    const guest = mountPlayer(board, null);
    players = [host, guest];
    host.host(a, { ...newHostSave('living', seed), state: follow(stateAt(seed, step), Date.now()), guest: me }, ({ state }) => steps.set(stepOf(state)));
    guest.join(b, { ...me, known: true });
    // A reload, or a copied link, comes back to the same answers at the same step.
    const url = new URL(location.href);
    url.searchParams.delete('skip');
    url.searchParams.set('seed', String(seed));
    url.searchParams.set('at', step);
    history.replaceState(null, '', url);
  };
  app.replaceChildren(el('div', { className: 'solo-page' }, board, steps.root));
  open(isStep(asked) ? asked : skipping() ? 'breakers' : 'opening');
}
