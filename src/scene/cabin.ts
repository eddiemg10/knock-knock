import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import '@fontsource/caveat/600.css';
import '@fontsource/caveat/700.css';
import './cabin.css';
import type { BreakersPuzzle, BreakersState, DeviceId, GameState, KnobResult, Pose, Seen } from '../core/types';
import { LABEL_MAX } from '../puzzles/breakers';
import { otherRole } from '../core/types';
import type { CreateScene } from './api';
import { CabinAudio } from './audio';
import { makeOutside, trimWindowSides } from './outside';
import { makeFingers, onTouchChange, usingTouch } from './touch';
import { onSettings, settings, settingsPanel } from './settings';
import { lampLight, makeFlame, useLightmaps, type LightRig } from './materials';
import { createCupboard } from './cupboard';
import { decorate } from './decor';
import { createDesk } from './desk';
import { createFellows } from './fellows';
import { createEnding } from './ending';
import { createLevel } from './level';
import { createIcing, type Pull } from './icing';
import { createMixing } from './mixing';
import { createOven } from './oven';
import { createOpening, type Facing, type Reads, type Spot } from './opening';
import { fullButton, isFull, leaveFull, toggleFull } from './fullscreen';
import { glow as light, whisper } from '../ui/glow';
import { GLOW, createHighlight } from './highlight';
import { createPicture } from './picture-passes';
import { createReflections, lighting } from './reflections';
import { sharpness } from './sharpness';
import { kitchenProps, loadHandwriting, needleAngle, panelProps } from './props';

const ASSETS = `${import.meta.env.BASE_URL}assets/`;
const EYE = 1.6;
const RADIUS = 0.24;
const SPEED = 2.1;
const REACH = 2.6;
const HOLD_MS = 1000;
const HOLD = 'Hold to lift';
/** Things that work for as long as they are held say so. */
const isHeld = (prompt: string | undefined) => prompt?.startsWith('Hold to') === true;
/** A failed knob try is seen for this long before the power goes. */
const TRY_MS = 750;
/** Long sounds that only ever play in the other room. Decoded, they are most of the memory sound takes. */
const OTHER_ROOM = {
  kitchen: ['fire_loop', 'living_radio_loop'],
  living: ['radio_loop', 'kettle_loop', 'fridge_loop', 'fan_loop', 'toaster_loop', 'stove_loop'],
} as const;
const DEVICES: readonly DeviceId[] = ['radio', 'kettle', 'pendant', 'fridge', 'fan', 'toaster'];

interface RoomInfo {
  groups: Record<string, { map: string; gain: number }>;
  spawn: { position: [number, number, number]; yaw: number };
  bounds: [number, number, number, number];
  colliders: [number, number, number, number][];
}

/** What only this screen knows: what is in hand, which page is open. Plain JSON. */
type View = Record<string, unknown>;

/** Prompts already shown, across both halves of a shared page. */
const taught = new Set<string>();

interface Target {
  /** Roomy invisible box that is easier to hit than the thing itself. */
  hit: THREE.Mesh;
  /** What it does. Only shown for things that have to be held, which nothing else would tell. */
  prompt(): string;
  press(): void;
}

/** One room, ready to be driven by state. */
interface Room {
  update(dt: number, now: number): void;
  apply(state: BreakersState, previous: BreakersState | null): void;
}

/** Only one scene on the page has the mouse, the keys and the sound. */
let active: symbol | null = null;
const listeners = new Set<() => void>();
const activate = (id: symbol) => {
  if (id !== active) sharpness.restart();
  active = id;
  for (const listener of listeners) listener();
};

const div = (className: string, text = '') => Object.assign(document.createElement('div'), { className, textContent: text });
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Exponential approach that behaves the same at any frame rate. */
const ease = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt);

export const createCabinScene: CreateScene = (container, { role, onIntent, onArm, controls, onToggleMute, watching, alone }) => {
  const id = Symbol(role);
  if (active === null && !watching) active = id;
  /** Watching only: a hidden room is not drawn. */
  let visible = true;
  /** The ending has the camera. */
  let film: (() => Pose) | 'away' | null = null;
  /** Where the player was looking before. */
  let home: [number, number] = [0, 0];

  // --- page -----------------------------------------------------------------
  const root = div('cabin idle');
  root.dataset.role = role;
  if (watching) {
    root.classList.add('watched');
    root.inert = true; // presses go to the page around it
  }
  const dot = div('cabin-dot');
  const ring = div('cabin-ring');
  const nameTag = whisper('cabin-name');
  const help = whisper('cabin-help');
  const sheet = div('cabin-paper');
  sheet.hidden = true;
  const loading = light(div('cabin-loading'), 'Lighting the lantern');
  container.append(root);

  const settingsBox = settingsPanel();
  const full = fullButton(() => read('fridge', ['To fill the screen on this phone, use Share, then “Add to Home Screen”.', 'Open Knock Knock from there and join with the same code.']));
  const corner = div('corner');
  corner.append(full.button, settingsBox.button);
  if (!watching) (controls ?? root).append(corner);
  const closer = Object.assign(document.createElement('button'), { type: 'button', className: 'cabin-closer act' });
  closer.onclick = () => (spot || zoomed ? stand() : inspect(spotAt()));

  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = role === 'kitchen' ? 1.75 : 1.15;
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', role === 'kitchen' ? 'The kitchen' : 'The living room');
  root.append(renderer.domElement, ring, dot, nameTag.root, help.root, sheet, closer, loading, settingsBox.panel);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0d14);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.06, 40);
  camera.rotation.order = 'YXZ';
  camera.layers.enable(GLOW);
  const picture = createPicture(renderer, scene, camera);
  const highlight = createHighlight(scene);

  const audio = new CabinAudio(ASSETS);
  audio.setVolume(settings.volume);
  void audio.load(OTHER_ROOM[role]);

  let disposed = false;
  let info: RoomInfo | null = null;
  let room: Room | null = null;
  let shown: BreakersState | null = null;
  let waiting: GameState | null = null;
  let arrived: (state: GameState) => void = () => undefined;
  const firstState = new Promise<GameState>((resolve) => (arrived = resolve));
  let opening: ReturnType<typeof createOpening> | null = null;
  let level: ReturnType<typeof createLevel> | null = null;
  let icing: ReturnType<typeof createIcing> | null = null;
  /** Puzzles that only need the state and the time. */
  const parts: { apply(state: GameState, initial: boolean): void; update(dt: number, now: number): void; view?(): View; setView?(view: View): void }[] = [];
  let lastSeen = { text: '{}', seen: {} as Seen };
  /** Watching: what the player's screen shows, from before this room was ready. */
  let seenEarly: Seen | null = null;
  const targets: Target[] = [];
  const time = { value: 0 };

  // --- looking and walking --------------------------------------------------
  let yaw = 0;
  let pitch = 0;
  let zoomed = false;
  /** Leaning in: 0 standing, 1 with the eye at the spot. */
  let lean = 0;
  let spot: Spot | null = null;
  const eyeAt = new THREE.Vector3();
  /** A turn of the head still to be made, on top of whatever the player does. */
  const turn = { yaw: 0, pitch: 0 };
  let before: { yaw: number; pitch: number } | null = null;
  const spots: Spot[] = [];
  let bob = 0;
  let lastStep = 0;
  const keys = new Set<string>();
  const feet = new THREE.Vector3();
  let muted = false;
  const locked = () => document.pointerLockElement === renderer.domElement;
  const cursor = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  ray.far = REACH;
  let hovered: Target | null = null;
  /** What a finger is resting on. */
  let touched: Target | null = null;
  let promptTimer = 0;

  const LOOK = 'Click to look around';
  const THUMBS = 'Left thumb to walk, right thumb to look. Tap things to use them.';
  const greet = () => {
    if (watching) return;
    root.classList.toggle('new', !taught.has('walk'));
    if (!taught.has('look')) help.set(usingTouch() ? THUMBS : LOOK);
  };
  greet();
  const offTouch = onTouchChange(greet);
  const syncActive = () => {
    audio.setActive(watching ? visible : active === id);
    if (taught.has('look') && active !== id) help.set('');
    if (active !== id) {
      keys.clear();
      fingers.drop();
      releaseHold();
    }
  };
  listeners.add(syncActive);

  const look = (dx: number, dy: number, sensitivity: number) => {
    const k = sensitivity * settings.sensitivity * (camera.fov / 62);
    yaw -= dx * k;
    pitch = THREE.MathUtils.clamp(pitch - dy * k, -1.35, 1.35);
  };

  const free = (x: number, z: number) => {
    if (!info) return false;
    const [x0, z0, x1, z1] = info.bounds;
    if (x < x0 + RADIUS || x > x1 - RADIUS || z < z0 + RADIUS || z > z1 - RADIUS) return false;
    return info.colliders.every(([a, b, c, d]) => {
      const dx = x - THREE.MathUtils.clamp(x, a, c);
      const dz = z - THREE.MathUtils.clamp(z, b, d);
      return dx * dx + dz * dz >= RADIUS * RADIUS;
    });
  };

  const walk = (dt: number) => {
    if (pulling) {
      const push = (a: string, b: string) => Number(keys.has(a) || keys.has(b));
      const px = 200 * dt;
      return pullBy((push('KeyD', 'ArrowRight') - push('KeyA', 'ArrowLeft')) * px, (push('KeyS', 'ArrowDown') - push('KeyW', 'ArrowUp')) * px);
    }
    const forward = fingers.stick.y + Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'));
    const side = fingers.stick.x + Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
    if ((!forward && !side) || !sheet.hidden) return;
    // Gently pushed, the stick walks slower.
    const length = (SPEED * dt) / Math.max(1, Math.hypot(forward, side));
    const dx = (-Math.sin(yaw) * forward + Math.cos(yaw) * side) * length;
    const dz = (-Math.cos(yaw) * forward - Math.sin(yaw) * side) * length;
    const before = feet.clone();
    if (free(feet.x + dx, feet.z)) feet.x += dx;
    if (free(feet.x, feet.z + dz)) feet.z += dz;
    bob += feet.distanceTo(before);
    if (bob - lastStep > 0.72) {
      lastStep = bob;
      audio.play('footstep_wood', { gain: 0.6 });
    }
  };

  // --- reading and labelling ------------------------------------------------
  /** The typed note being read. */
  let note: { kind: string; lines: readonly string[] } | null = null;
  const read = (kind: string, lines: readonly string[]) => {
    const card = div(kind);
    for (const text of lines) card.append(Object.assign(document.createElement('p'), { textContent: text }));
    hold(card);
    note = { kind, lines };
  };
  const hold = (card: HTMLElement) => {
    openPage = note = over = null;
    sheet.replaceChildren(card);
    sheet.hidden = false;
    root.classList.add('reading');
    keys.clear();
    audio.play('paper_pick');
  };
  /** A page that is drawn, not typed. The same canvas the thing in the room is painted with, so it changes as that does. */
  const show = (page: HTMLCanvasElement) => {
    page.className = 'cabin-page';
    hold(page);
  };
  /** Every drawn page by name, so a watching copy can open the same one. */
  const book = new Map<string, () => void>();
  let openPage: string | null = null;
  /** What a click does to the open page instead of closing it: turn it over. */
  let over: (() => void) | null = null;
  const reads: Reads = (name, map, back) => {
    const open = () => {
      show(map.image as HTMLCanvasElement);
      openPage = name;
      const other = back?.();
      if (other) over = () => {
        show(other.image as HTMLCanvasElement);
        openPage = `${name} back`;
      };
    };
    book.set(name, open);
    if (back) book.set(`${name} back`, () => {
      const other = back();
      if (!other) return;
      show(other.image as HTMLCanvasElement);
      openPage = `${name} back`;
    });
    return open;
  };
  const turnOrClose = () => (over ? over() : closeSheet());
  const closeSheet = () => {
    if (sheet.hidden) return;
    openPage = note = over = null;
    sheet.hidden = true;
    root.classList.remove('reading');
    audio.play('paper_put');
  };
  /** Show what another screen's `getSeen` gave. It crossed the network: whatever is unknown is ignored. */
  const showSeen = (seen: Seen) => {
    level?.setView(seen);
    for (const part of parts) part.setView?.(seen);
    const { kind, lines } = (seen.note ?? {}) as { kind?: unknown; lines?: unknown };
    const typed = typeof kind === 'string' && /^[a-z-]+$/.test(kind) && Array.isArray(lines) ? { kind, lines: lines.slice(0, 20).map(String) } : null;
    const drawn = typeof seen.page === 'string' ? book.get(seen.page) : undefined;
    if (typed) {
      if (JSON.stringify(typed) !== JSON.stringify(note)) read(typed.kind, typed.lines);
    } else if (!drawn) closeSheet();
    else if (seen.page !== openPage) drawn();
  };
  let editor: HTMLElement | null = null;
  const editLabel = (index: number) => {
    editor?.remove();
    keys.clear();
    if (locked()) document.exitPointerLock();
    const form = document.createElement('form');
    form.className = 'cabin-label';
    const input = Object.assign(document.createElement('input'), { maxLength: LABEL_MAX, value: shown?.labels[index] ?? '', autocomplete: 'off' });
    input.setAttribute('aria-label', `Label for switch ${index + 1}`);
    form.append(light(document.createElement('p'), `Switch ${index + 1}. ${usingTouch() ? 'Tap outside' : '[Enter]'} to save.`), input);
    let done = false;
    const finish = (save: boolean) => {
      if (done) return;
      done = true;
      if (save) onIntent({ type: 'breaker/label', index, text: input.value });
      form.remove();
      editor = null;
      renderer.domElement.focus();
      if (save && !usingTouch()) lock();
      window.scrollTo(0, 0); // iOS leaves the page where its keyboard pushed it
    };
    form.onsubmit = (event) => {
      event.preventDefault();
      finish(true);
    };
    input.onkeydown = (event) => {
      event.stopPropagation();
      if (event.key === 'Escape') finish(false);
    };
    input.onblur = () => finish(true);
    editor = form;
    root.append(form);
    input.focus();
    input.select();
  };

  // --- pointer and keys -----------------------------------------------------
  let holdFrom: number | null = null;
  let holdDone = false;
  /** What to do when the button or finger comes up. */
  let letGo: (() => void) | null = null;
  const grab = (then: () => void) => {
    if (alone) return say('You keep holding it. Now the other room.');
    letGo = then;
    ring.dataset.shared = 'true'; // your half fills, and your partner's when they hold too
    ring.style.opacity = '1';
  };
  /** Something the pointer moves around, instead of the camera, for as long as it is held. */
  let pulling: Pull | null = null;
  const pull = (handlers: Pull) => {
    pulling = handlers;
    letGo = () => {
      pulling = null;
      handlers.end();
    };
  };
  /** Pixels, or for the keys a steady push, turned into board radii. */
  const pullBy = (dx: number, dy: number) => {
    const px = Math.max(240, renderer.domElement.clientHeight) * 0.34;
    pulling?.move(dx / px, dy / px);
  };
  const releaseHold = () => {
    const then = letGo;
    letGo = null;
    then?.();
    holdFrom = null;
    delete ring.dataset.shared;
    ring.style.opacity = '0';
    ring.style.left = ring.style.top = '';
  };
  const lock = () => {
    // Rejected on touch devices and when asked again too soon after Escape; dragging still works then.
    try {
      void Promise.resolve(renderer.domElement.requestPointerLock()).catch(() => undefined);
    } catch {
      /* not supported */
    }
  };
  const middle = new THREE.Vector2();
  const aim = (at = locked() || usingTouch() ? middle : cursor) => {
    ray.setFromCamera(at, camera);
    const hits = ray.intersectObjects(targets.map((t) => t.hit), false);
    return targets.find((t) => t.hit === hits[0]?.object) ?? null;
  };
  let drag: { x: number; y: number; moved: number; fresh: boolean } | null = null;
  const onScreen = (x: number, y: number, to = new THREE.Vector2()) => {
    const box = renderer.domElement.getBoundingClientRect();
    return to.set(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2);
  };
  const place = (event: PointerEvent) => onScreen(event.clientX, event.clientY, cursor);

  /** The smallest thing worth a closer look in the middle of the view, if it is not far away. */
  const spotAt = () => {
    ray.setFromCamera(locked() || usingTouch() ? middle : cursor, camera);
    const hit = new THREE.Vector3();
    let best: Spot | null = null;
    for (const s of spots)
      if (!s.off && ray.ray.intersectBox(s.box, hit) && hit.distanceTo(camera.position) < 3.6 && (!best || s.w * s.h < best.w * best.h)) best = s;
    return best;
  };
  /** Lean in and look at it squarely. With nothing there, just narrow the view. */
  const inspect = (to: Spot | null) => {
    if (spot || zoomed || !sheet.hidden || editor) return;
    if (!to) {
      if (level?.readHand()) return;
      zoomed = true;
      return;
    }
    spot = to;
    before = { yaw, pitch };
    const tall = Math.tan(THREE.MathUtils.degToRad((camera.aspect < 1 ? 74 : 62) / 2));
    const far = Math.max(to.close ?? 0.42, (to.h / 2 / tall) * 1.25, (to.w / 2 / (tall * camera.aspect)) * 1.12);
    eyeAt.copy(to.at).addScaledVector(to.normal, far);
    eyeAt.y += to.rise;
    const away = Math.hypot(eyeAt.x - to.at.x, eyeAt.z - to.at.z);
    face(Math.atan2(eyeAt.x - to.at.x, eyeAt.z - to.at.z), Math.atan2(to.at.y - eyeAt.y, away));
  };
  const face = (toYaw: number, toPitch: number) => {
    turn.yaw = THREE.MathUtils.euclideanModulo(toYaw - yaw + Math.PI, Math.PI * 2) - Math.PI;
    turn.pitch = toPitch - pitch;
  };
  const leanTo = (to: Spot) => {
    if (spot !== to) {
      stand();
      return inspect(to);
    }
    const away = Math.hypot(eyeAt.x - to.at.x, eyeAt.z - to.at.z);
    face(Math.atan2(eyeAt.x - to.at.x, eyeAt.z - to.at.z), Math.atan2(to.at.y - eyeAt.y, away));
  };
  const near = () => zoomed || spot !== null;
  const stand = () => {
    zoomed = false;
    if (!spot) return;
    spot = null;
    if (before) face(before.yaw, before.pitch);
  };
  const addSpot = (at: THREE.Vector3, w: number, h: number, facing: Facing, rise = 0) => {
    const normal = typeof facing === 'string' ? { south: vec(0, 0, 1), north: vec(0, 0, -1), west: vec(-1, 0, 0), east: vec(1, 0, 0) }[facing] : facing.clone().normalize();
    const size = Math.abs(normal.y) > 0.5 ? vec(w, 0.16, h) : Math.abs(normal.x) > 0.5 ? vec(0.16, h, w) : vec(w, h, 0.16);
    const made: Spot = { at: at.clone(), w, h, normal, rise, box: new THREE.Box3().setFromCenterAndSize(at, size) };
    spots.push(made);
    return made;
  };
  // Mouse events, because with one button already down the browser sends no pointer event for the second.
  const onButton = (event: MouseEvent) => {
    if (event.button === 2) inspect(spotAt());
    else if (event.button === 0 && event.buttons & 2) aim()?.press();
  };
  const onButtonUp = (event: MouseEvent) => {
    if (event.button === 2) stand();
    if (event.button === 0) releaseHold();
  };
  // An iPad may take a downward swipe as leaving full screen, unless the game claims it.
  renderer.domElement.addEventListener('touchmove', (event) => event.cancelable && event.preventDefault(), { passive: false });
  renderer.domElement.addEventListener('mousedown', onButton);
  window.addEventListener('mouseup', onButtonUp);

  /** What a fingertip is on: exactly under it, or failing that, just beside it. */
  const under = (x: number, y: number) => {
    let found = aim(onScreen(x, y));
    for (let i = 0; !found && i < 16; i++) {
      const r = i < 8 ? 12 : 24;
      found = aim(onScreen(x + Math.cos((i * Math.PI) / 4) * r, y + Math.sin((i * Math.PI) / 4) * r));
    }
    return found;
  };
  const say = (text: string) => {
    nameTag.set(text);
    clearTimeout(promptTimer);
    promptTimer = window.setTimeout(() => nameTag.set(''), 1800 + text.length * 50);
  };
  const fingers = makeFingers(root, renderer.domElement, {
    hold(x, y) {
      const it = under(x, y);
      if (!it || !(isHeld(it.prompt()) || it.hit.userData.pulls)) return false;
      it.press();
      if (pulling) return true;
      const box = root.getBoundingClientRect();
      ring.style.left = `${x - box.left}px`;
      ring.style.top = `${y - box.top}px`;
      return true;
    },
    release: () => releaseHold(),
    drag(dx, dy) {
      if (!pulling) return false;
      pullBy(dx, dy);
      return true;
    },
    touch(x, y) {
      touched = sheet.hidden && !editor ? under(x, y) : null;
    },
    lift() {
      touched = null;
    },
    tap(x, y) {
      const it = under(x, y);
      if (it) return it.press();
      ray.far = 8;
      const beyond = aim(onScreen(x, y));
      ray.far = REACH;
      if (beyond) say('Step closer');
    },
    look: (dx, dy) => look(dx, dy, (3.2 * THREE.MathUtils.degToRad(62)) / Math.max(320, renderer.domElement.clientHeight)),
    zoom: (near) => (near ? inspect(spotAt()) : stand()),
  });
  renderer.domElement.addEventListener('pointerdown', (event) => {
    settingsBox.close();
    if (event.pointerType !== 'mouse') {
      activate(id);
      if (!taught.has('look')) {
        taught.add('look');
        clearTimeout(helpTimer);
        helpTimer = window.setTimeout(() => help.set(''), 4000);
      }
      return;
    }
    const fresh = active !== id || !taught.has('look');
    taught.add('look');
    activate(id);
    audio.resume();
    renderer.domElement.focus();
    place(event);
    if (event.button !== 0) return; // the right button has its own handler below
    drag = { x: event.clientX, y: event.clientY, moved: 0, fresh };
    if (locked()) aim()?.press();
    else {
      if (!fresh) aim()?.press();
      if (event.pointerType === 'mouse' && holdFrom === null && !editor) lock();
    }
    if (!taught.has('walk')) {
      taught.add('walk');
      help.set('[W][A][S][D] to walk. Hold right-click to look closer.');
      clearTimeout(helpTimer);
      helpTimer = window.setTimeout(() => {
        help.set('[F] for full screen, [Esc] for settings.');
        helpTimer = window.setTimeout(() => help.set(''), 4500);
      }, 5000);
    } else if (help.text === LOOK) help.set('');
  });
  let helpTimer = 0;
  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    if (pulling && (locked() || drag)) {
      pullBy(event.movementX, event.movementY);
      if (drag) [drag.x, drag.y] = [event.clientX, event.clientY];
    } else if (locked()) look(event.movementX, event.movementY, 0.0018);
    else if (drag) {
      drag.moved += Math.abs(event.clientX - drag.x) + Math.abs(event.clientY - drag.y);
      if (holdFrom === null) look(drag.x - event.clientX, drag.y - event.clientY, 0.004);
      drag.x = event.clientX;
      drag.y = event.clientY;
      place(event);
    } else if (event.target === renderer.domElement) place(event);
  };
  const onUp = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') {
      // Phones only allow sound once a finger lifts, not when it lands.
      if (active === id) audio.resume();
      return;
    }
    drag = null;
    releaseHold();
  };
  const typing = (event: Event) => event.target instanceof HTMLInputElement;
  const onKey = (event: KeyboardEvent) => {
    if (active !== id || film || typing(event)) return;
    if (!sheet.hidden && ['Escape', 'KeyE', 'Space', 'Enter'].includes(event.code)) return closeSheet();
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // In full screen Chrome leaves Escape to the game: first it frees the mouse, then it leaves.
    if (event.code === 'Escape') {
      if (settingsBox.open) settingsBox.close();
      else if (locked()) document.exitPointerLock();
      else if (isFull()) leaveFull();
      return;
    }
    if (event.code === 'KeyF' && !event.repeat) return void toggleFull();
    if (event.code.startsWith('Arrow') || event.code === 'Space') event.preventDefault();
    if (event.code === 'KeyE' && !event.repeat) {
      audio.resume();
      aim()?.press();
    } else keys.add(event.code);
  };
  const onKeyUp = (event: KeyboardEvent) => {
    keys.delete(event.code);
    if (event.code === 'KeyE') releaseHold();
  };
  const onBlur = () => {
    keys.clear();
    fingers.drop();
    stand();
    releaseHold();
  };
  const onLock = () => {
    root.classList.toggle('idle', !locked());
    corner.classList.toggle('off', locked()); // out of reach while the mouse turns the head
  };
  // With the mouse captured, a click on the open sheet arrives at the canvas, not at the sheet.
  renderer.domElement.addEventListener('pointerdown', (event) => {
    if (sheet.hidden) return;
    event.stopImmediatePropagation();
    turnOrClose();
  }, { capture: true });
  sheet.addEventListener('pointerdown', () => turnOrClose());
  root.addEventListener('contextmenu', (event) => event.preventDefault());
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  /** Browsers keep sound off until the page is touched, and a watched room gets no presses of its own. */
  const wake = () => audio.resume();
  if (watching) for (const event of ['pointerup', 'keydown']) window.addEventListener(event, wake);
  document.addEventListener('pointerlockchange', onLock);

  // --- the rooms ------------------------------------------------------------
  const addTarget = (at: THREE.Vector3, size: [number, number, number], prompt: string | (() => string), press: () => void) => {
    const hit = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial());
    hit.visible = false; // the raycaster still sees it
    hit.position.copy(at);
    hit.updateMatrixWorld();
    scene.add(hit);
    targets.push({ hit, prompt: typeof prompt === 'string' ? () => prompt : prompt, press });
    return hit;
  };

  /** Fade the glow of a named part between its authored strength and off. */
  const glow = (gltf: THREE.Object3D, name: string) => {
    const mesh = gltf.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
    const material = mesh instanceof THREE.Mesh ? ((mesh.material as THREE.MeshStandardMaterial).clone()) : new THREE.MeshStandardMaterial();
    if (mesh instanceof THREE.Mesh) mesh.material = material;
    const full = material.emissiveIntensity;
    const colour = material.emissive.clone();
    material.emissiveIntensity = 0;
    return {
      set(level: number, tint?: THREE.Color) {
        material.emissiveIntensity = full * level;
        material.emissive.copy(tint ?? colour);
      },
    };
  };

  function makeKitchen(gltf: THREE.Object3D, light: Record<string, Weight>, puzzle: BreakersPuzzle): Room {
    const props = kitchenProps(puzzle.writing);
    scene.add(props.group);
    const at: Record<DeviceId | 'stove', THREE.Vector3> = {
      radio: vec(2.2, 1.43, 0.98), kettle: vec(-1.35, 1, -1.7), pendant: vec(-1, 1.8, 0.2), fridge: vec(2, 0.5, -1.6),
      fan: vec(0, 1.75, -1.74), toaster: vec(-0.8, 1, -1.76), stove: vec(0, 0.7, -1.6),
    };
    const level: Record<DeviceId, number> = { radio: 0, kettle: 0, pendant: 0, fridge: 0, fan: 0, toaster: 0 };
    const on: Record<DeviceId, boolean> = { radio: false, kettle: false, pendant: false, fridge: false, fan: false, toaster: false };
    const parts: Record<DeviceId, ReturnType<typeof glow>> = {
      radio: glow(gltf, 'radio.dial'), kettle: glow(gltf, 'kettle.lamp'), pendant: glow(gltf, 'lights.bulb'),
      fridge: glow(gltf, 'fridge.lamp'), fan: glow(gltf, 'fan.lamp'), toaster: glow(gltf, 'toaster.glow'),
    };
    const burner = glow(gltf, 'stove.glow');
    const pilot = glow(gltf, 'stove.pilot');
    const lamp = gltf.getObjectByName('stovepilot');
    if (lamp) lamp.position.x += 0.112; // the oven's dial sits where it was baked
    const blades = gltf.getObjectByName('fanblades');
    const hands = ['clockhour', 'clockminute', 'clocksecond'].map((n) => gltf.getObjectByName(n));
    const old = gltf.getObjectByName('note');
    if (old) old.visible = false; // replaced by the three pieces of writing

    const steam = Array.from({ length: 7 }, (_, i) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff(), transparent: true, depthWrite: false, opacity: 0, color: 0xcfd6e6 }));
      s.userData.t = i / 7;
      scene.add(s);
      return s;
    });
    const spout = gltf.getObjectByName('anchorkettlespout')?.position ?? vec(-1.55, 1.09, -1.66);

    addTarget(props.stoveCard.position, [0.27, 0.22, 0.05], 'Read the card', () => read('stove', puzzle.writing.stove));
    addTarget(props.fridgeNote.position, [0.26, 0.2, 0.05], 'Read the note', () => read('fridge', puzzle.writing.fridge));
    addTarget(props.hoodNote.position, [0.14, 0.14, 0.05], 'Read the note', () => read('hood', puzzle.writing.hood));
    addSpot(props.stoveCard.position, 0.36, 0.3, 'south');
    addSpot(props.fridgeNote.position, 0.34, 0.28, 'south');
    addSpot(props.hoodNote.position, 0.18, 0.18, 'south');
    addSpot(vec(0.02, 0.84, -1.35), 0.95, 0.3, 'south', 0.12);
    let twist = 0;
    addTarget(vec(0.175, 0.826, -1.35), [0.1, 0.1, 0.09], () => (shown?.solved ? '' : 'Turn the stove on'), () => {
      if (shown?.solved) return;
      twist = 1;
      audio.play('switch_off', { position: at.stove, gain: 0.6, rate: 1.25 });
      onIntent({ type: 'stove/turn-knob' });
    });

    let fire = 0;
    let fireTo = 0;
    const orange = new THREE.Color(0xff5a12);
    const dull = new THREE.Color(0xa81c08);
    const white = new THREE.Color(0xfff2e0);
    const fireTint = orange.clone();
    let flare = 0; // the pendant, just before the burnt switch gives out
    let blinkUntil = 0;
    let fade = 6;
    let timer = 0;
    let feeds: number | null = null;
    let lastSecond = -1;
    const later = (run: () => void, ms: number) => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = 0;
        run();
      }, ms);
    };

    const power = (powered: Record<DeviceId, boolean>, quiet: boolean, together: boolean) => {
      for (const device of DEVICES) {
        const now = powered[device];
        if (now === on[device]) continue;
        on[device] = now;
        const position = at[device];
        if (now) {
          if (device === 'radio') audio.startLoop('radio', (tune = 'radio_loop'), { position, fade: 0.8, gain: 2 * settings.ambience });
          if (device === 'kettle') audio.startLoop('kettle', 'kettle_loop', { position, gain: 0.35 });
          if (device === 'fridge') audio.startLoop('fridge', 'fridge_loop', { position, fade: 1.2 });
          if (device === 'fan') audio.startLoop('fan', 'fan_loop', { position, fade: 0.6 });
          if (device === 'toaster') audio.startLoop('toaster', 'toaster_loop', { position });
        } else {
          if (device === 'radio') tune = null;
          audio.stopLoop(device, { fade: device === 'fan' ? 0.7 : 0.1 });
        }
        if (quiet) continue;
        if (now && device === 'radio') audio.play('radio_tune_on', { position });
        if (now && device === 'toaster') audio.play('toaster_down', { position });
        if (device === 'fridge') audio.play(now ? 'fridge_start' : 'fridge_stop', { position });
        if (device === 'pendant' && !together) audio.play(now ? 'light_on' : 'light_off', { position });
      }
    };
    const goDark = (state: BreakersState) => {
      power(state.powered, false, true);
      audio.play('fuse_trip', { gain: 0.3, rate: 0.62 }); // through the wall
      audio.play('power_down');
      fireTo = 0;
    };
    const tryStove: Record<KnobResult, () => void> = {
      DEAD: () => {},
      NO_POWER: () => {},
      NO_FAN: () => {
        blinkUntil = time.value + 1.8;
        [0, 220, 440, 900, 1120, 1340].forEach((ms) => window.setTimeout(() => !disposed && audio.play('clock_tick', { position: at.stove, gain: 2.2, rate: 1.5 }), ms));
      },
      BURNT: () => (flare = 1),
      TOO_LITTLE: () => {
        audio.play('stove_ignite', { position: at.stove, gain: 0.5, rate: 0.8 });
        fireTint.copy(dull);
        fireTo = 0.28;
        fade = 5;
      },
      TOO_MUCH: () => {
        audio.play('stove_ignite', { position: at.stove, rate: 1.3 });
        fireTint.copy(white);
        fireTo = 3.4;
        fade = 14;
      },
      LIT: () => {},
    };

    return {
      apply(state, previous) {
        const nowFeeds = state.puzzle.circuits.filter((c, i) => c.feeds === 'stove' && state.switches[i]).length;
        if (previous && feeds !== null && nowFeeds !== feeds)
          if (nowFeeds > feeds) audio.play('fuse_reset', { position: at.stove, gain: 0.8, rate: 0.7 });
          else audio.play('switch_off', { position: at.stove, gain: 0.5, rate: 1.1 });
        feeds = nowFeeds;
        const tripped = previous !== null && state.trips !== previous.trips;
        const turned = previous !== null && state.knob.turns !== previous.knob.turns;
        const result = turned ? state.knob.result : null;
        if (result) tryStove[result]();
        if (state.solved) {
          clearTimeout(timer);
          timer = 0;
          fireTint.copy(orange);
          fireTo = 1;
          fade = 1.4;
          if (previous && !previous.solved) {
            audio.play('stove_ignite', { position: at.stove });
            window.setTimeout(() => !disposed && audio.play('solved'), 700);
          }
          audio.startLoop('stove', 'stove_loop', { position: at.stove, fade: 1.5 });
          power(state.powered, previous === null, false);
        } else if (tripped && result) later(() => goDark(state), result === 'BURNT' ? 260 : TRY_MS);
        else if (tripped) goDark(state);
        else if (!timer || state.main) {
          clearTimeout(timer);
          timer = 0;
          power(state.powered, previous === null, state.surgeUntil !== null);
          if (!result) fireTo = 0;
        }
      },
      update(dt, now) {
        for (const device of DEVICES) {
          const rate = { radio: 5, kettle: 9, pendant: 14, fridge: 9, fan: 8, toaster: on.toaster ? 1.6 : 3 }[device];
          level[device] = ease(level[device], on[device] ? 1 : 0, rate, dt);
          parts[device].set(level[device]);
        }
        flare = Math.max(0, flare - dt * 3.2);
        const lamp = level.pendant * (1 + flare * 2.5 * (0.6 + Math.random() * 0.4));
        parts.pendant.set(lamp);
        fire = ease(fire, fireTo, fade, dt);
        burner.set(fire * 0.6, fireTint);
        pilot.set(shown?.solved ? 1 : 0);
        light.lights?.setScalar(lamp);
        light.fan?.setScalar(level.fan);
        light.stove?.set(fireTint.r, fireTint.g * 3.4 + 0.02, fireTint.b * 6).multiplyScalar(fire * 0.8);
        light.base?.setScalar(0.96 + 0.04 * Math.sin(now * 7.3) * Math.sin(now * 3.1));
        if (blades) blades.rotation.y += level.fan * dt * 16;
        const blink = now < blinkUntil && Math.floor((blinkUntil - now) / 0.3) % 2 === 1;
        (props.hoodLamp.material as THREE.MeshStandardMaterial).emissiveIntensity = blink ? 6 : 0;
        twist = Math.max(0, twist - dt * 1.9);
        props.knob.rotation.z = shown?.solved ? -1.5 : -1.5 * Math.sin(Math.min(1, (1 - twist) * 3) * Math.PI * 0.5) * Math.min(1, twist * 2);
        steam.forEach((s) => {
          s.userData.t = (s.userData.t + dt * 0.33) % 1;
          const t = s.userData.t as number;
          s.position.set(spout.x - 0.02 + Math.sin(t * 5 + now) * 0.025 * t, spout.y + t * 0.42, spout.z);
          s.scale.setScalar(0.05 + t * 0.2);
          s.material.opacity = level.kettle * 0.16 * Math.sin(Math.PI * t);
        });
        const date = new Date();
        const [hour, minute, second] = hands;
        if (second) second.rotation.z = (-date.getSeconds() / 60) * Math.PI * 2;
        if (minute) minute.rotation.z = (-(date.getMinutes() + date.getSeconds() / 60) / 60) * Math.PI * 2;
        if (hour) hour.rotation.z = (-((date.getHours() % 12) + date.getMinutes() / 60) / 12) * Math.PI * 2;
        if (date.getSeconds() !== lastSecond) {
          lastSecond = date.getSeconds();
          audio.play('clock_tick', { position: vec(1.02, 1.985, -1.98), gain: 0.3 * settings.ambience });
        }
      },
    };
  }

  function makeLiving(gltf: THREE.Object3D, light: Record<string, Weight>, puzzle: BreakersPuzzle): Room {
    const levers = puzzle.circuits.map((_, i) => gltf.getObjectByName(`switch${i}`)!);
    const leds = puzzle.circuits.map((_, i) => glow(gltf, `switch.led.${i}`));
    const handle = gltf.getObjectByName('fusehandle')!;
    const lamp = glow(gltf, 'panel.lamp');
    const props = panelProps(levers.map((l) => l.position.x), puzzle);
    scene.add(props.group);
    const panelAt = vec(1.6, 1.45, -2.4);

    levers.forEach((lever, index) => {
      addTarget(lever.position.clone().add(vec(0, 0.014, 0.012)), [0.058, 0.118, 0.05], '', () =>
        onIntent({ type: 'breaker/toggle', index }));
      addTarget(props.labels[index]!.mesh.position, [0.062, 0.056, 0.016], 'Write a label', () => editLabel(index));
    });
    addSpot(vec(1.66, 1.45, -2.38), 0.98, 0.6, 'south');
    addSpot(vec(props.plate.position.x, props.plate.position.y + 0.2, -2.42), 0.52, 0.74, 'south');
    addTarget(props.plate.position, [0.48, 0.2, 0.04], '', () => read('plate', puzzle.writing.plate));
    addTarget(vec(handle.position.x, 1.45, -2.36), [0.13, 0.27, 0.12], () => (shown?.main ? '' : HOLD), () => {
      if (shown?.main) return;
      holdFrom = performance.now();
      holdDone = false;
      audio.play('switch_on', { position: panelAt, gain: 0.4, rate: 0.7 });
    });

    let needle = 0;
    let needleV = 0;
    let load = 0;
    let main = false;
    let warning: BreakersState['warning'] = null;
    let down = 1.4;
    let dip = 0;
    let solved = 0;
    let sparks = 0;
    let timer = 0;
    const warm = new THREE.Color(0xffc58a);
    const green = new THREE.Color(0xc4ffa0);
    const tint = warm.clone();
    const spark = new THREE.Points(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(90), 3)),
      new THREE.PointsMaterial({ color: new THREE.Color(8, 5, 2), size: 0.007, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    spark.frustumCulled = false;
    spark.visible = false;
    scene.add(spark);
    const velocity = Array.from({ length: 30 }, () => vec(0, 0, 0));
    let burnt = -1;
    const smoke = Array.from({ length: 4 }, (_, i) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff(), transparent: true, depthWrite: false, opacity: 0, color: 0x8a8480 }));
      s.userData.t = i / 4;
      scene.add(s);
      return s;
    });
    let smokeLeft = 0;

    const drop = (state: BreakersState) => {
      main = state.main;
      load = state.load;
      dip = 1;
      audio.play('fuse_trip', { position: panelAt });
      audio.play('power_down', { position: panelAt });
    };

    return {
      apply(state, previous) {
        clearTimeout(timer);
        warning = state.warning;
        if (state.solved && !previous?.solved) window.setTimeout(playWireless, previous ? 5000 : 0, previous !== null);
        burnt = state.puzzle.circuits.findIndex((c) => c.burnt);
        props.burn(burnt);
        state.switches.forEach((on, i) => {
          if (previous && previous.switches[i] !== on) audio.play(on ? 'switch_on' : 'switch_off', { position: levers[i]!.position });
        });
        state.labels.forEach((text, i) => {
          if (text !== (previous?.labels[i] ?? '')) props.labels[i]!.write(text);
        });
        const tripped = previous !== null && state.trips !== previous.trips;
        const result = previous !== null && state.knob.turns !== previous.knob.turns ? state.knob.result : null;
        if (result === 'BURNT') {
          sparks = 1;
          smokeLeft = 3;
          const p = spark.geometry.attributes.position as THREE.BufferAttribute;
          velocity.forEach((v, i) => {
            const from = levers[burnt]!.position;
            p.setXYZ(i, from.x, from.y, from.z + 0.02);
            v.set((Math.random() - 0.5) * 1.4, Math.random() * 1.3, Math.random() * 1.1);
          });
        }
        if (tripped) {
          if (result) timer = window.setTimeout(() => drop(state), result === 'BURNT' ? 260 : TRY_MS);
          else drop(state);
        } else {
          if (previous && state.main && !previous.main) audio.play('fuse_reset', { position: panelAt });
          main = state.main;
          load = state.load;
        }
        if (previous && state.solved && !previous.solved) window.setTimeout(() => !disposed && audio.play('solved'), 700);
      },
      update(dt, now) {
        const held = holdFrom === null ? 0 : Math.min(1, (performance.now() - holdFrom) / HOLD_MS);
        if (holdFrom !== null) {
          ring.style.opacity = held > 0.04 ? '1' : '0';
          ring.style.setProperty('--p', String(held));
          if (held >= 1 && !holdDone) {
            holdDone = true;
            taught.add(HOLD);
            nameTag.set('');
            onIntent({ type: 'breaker/lift-main' });
            releaseHold();
          }
        }
        down = ease(down, main ? 0 : 1.4 * (1 - held * 0.92), main || held ? 18 : 13, dt);
        handle.rotation.x = down;
        levers.forEach((lever, i) => {
          const on = shown?.switches[i] ?? true;
          lever.rotation.x = ease(lever.rotation.x, on ? -0.44 : 0.44, 26, dt);
          leds[i]!.set(on && main ? 1 : 0.04);
        });
        // A real needle has weight: a damped spring that overshoots a little, then rests exactly on its tick.
        const step = Math.min(dt, 0.033);
        needleV += ((load - needle) * 95 - needleV * 13) * step;
        needle = Math.max(-0.3, needle + needleV * step);
        props.needle.rotation.z = needleAngle(needle);
        props.low.emissiveIntensity = ease(props.low.emissiveIntensity, warning === 'LOW' ? 3 : 0, 12, dt);
        props.high.emissiveIntensity = ease(props.high.emissiveIntensity, warning === 'HIGH' ? 3 : 0, 12, dt);
        dip = Math.max(0, dip - dt * 1.4);
        solved = ease(solved, shown?.solved ? 1 : 0, 2, dt);
        tint.copy(warm).lerp(green, solved);
        const bright = 1 - dip * 0.8 * (0.6 + 0.4 * Math.sin(now * 60));
        lamp.set(bright * 0.35, tint);
        light.panel?.setRGBLike(tint.r / warm.r, tint.g / warm.g, tint.b / warm.b, bright * 0.42);
        light.fire?.setScalar(0.9 + 0.1 * Math.sin(now * 9.1) * Math.sin(now * 5.3) + 0.06 * Math.sin(now * 23));
        if (sparks > 0) {
          sparks -= dt * 1.3;
          const p = spark.geometry.attributes.position as THREE.BufferAttribute;
          velocity.forEach((v, i) => {
            v.y -= 4.5 * dt;
            p.setXYZ(i, p.getX(i) + v.x * dt, p.getY(i) + v.y * dt, p.getZ(i) + v.z * dt);
          });
          p.needsUpdate = true;
          (spark.material as THREE.PointsMaterial).opacity = Math.max(0, sparks);
        }
        spark.visible = sparks > 0;
        smokeLeft = Math.max(0, smokeLeft - dt);
        const from = levers[burnt]?.position;
        smoke.forEach((s) => {
          s.userData.t = (s.userData.t + dt * 0.45) % 1;
          const t = s.userData.t as number;
          if (from) s.position.set(from.x + Math.sin(t * 6) * 0.015, from.y + 0.03 + t * 0.3, from.z + 0.05);
          s.scale.setScalar(0.04 + t * 0.13);
          s.material.opacity = Math.min(1, smokeLeft) * 0.35 * Math.sin(Math.PI * t);
        });
      },
    };
  }

  /** The radio playing in this room: the kitchen's while its circuit is on, the living room's once the power is back for good. */
  let tune: string | null = null;
  const playWireless = (tuneIn: boolean) => {
    if (disposed || tune) return;
    const position = vec(0.9, 0.85, 2.32);
    tune = 'living_radio_loop';
    if (tuneIn) audio.play('radio_tune_on', { position, gain: 0.6 * settings.ambience });
    audio.startLoop('radio', tune, { position, fade: 2.5, gain: 1.4 * settings.ambience });
  };

  /** Background only: at the default setting the wind and fire sit well under everything that matters. */
  const ambience = () => {
    audio.startLoop('wind', 'wind_loop', { gain: 0.4 * settings.ambience });
    if (role === 'living') audio.startLoop('fire', 'fire_loop', { gain: 0.6 * settings.ambience, position: vec(-0.5, 0.4, -2.3) });
    if (tune) audio.startLoop('radio', tune, { gain: (role === 'living' ? 1.4 : 2) * settings.ambience });
  };
  const offSettings = onSettings(() => {
    audio.setVolume(settings.volume);
    if (room) ambience();
  });

  // --- loading --------------------------------------------------------------
  const load = async () => {
    const textures = new THREE.TextureLoader();
    const [roomInfo, gltf, forest] = await Promise.all([
      fetch(`${ASSETS}${role}.json`).then((r) => r.json() as Promise<RoomInfo>),
      new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${ASSETS}${role}.glb`),
      textures.loadAsync(`${ASSETS}forest.webp`),
      loadHandwriting(),
    ]);
    const names = Object.keys(roomInfo.groups);
    const maps = await Promise.all(names.map((n) => textures.loadAsync(ASSETS + roomInfo.groups[n]!.map)));
    if (disposed) return;
    for (const map of maps) {
      map.flipY = false;
      map.channel = 1;
      map.colorSpace = THREE.NoColorSpace;
      map.anisotropy = 4;
    }
    const light: Record<string, Weight> = {};
    const rig: LightRig = { maps, gains: names.map((n) => roomInfo.groups[n]!.gain), weights: names.map((n) => (light[n] = new Weight(1, 1, 1))) };

    const baked = new Map<THREE.Material, THREE.Material>();
    const swap = new Map<THREE.Object3D, THREE.Mesh>();
    let flames = 0;
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => {
      if (o.name.startsWith('anchor')) o.visible = false;
      if (!(o instanceof THREE.Mesh)) return;
      const material = o.material as THREE.MeshStandardMaterial;
      if (material.name === 'backdrop' || material.name === 'dusk') {
        o.visible = false; // the older painted view
        return;
      }
      for (const t of [material.map, material.normalMap, material.roughnessMap]) if (t) t.anisotropy = 8;
      if (o.name.startsWith('flame')) {
        const box = new THREE.Box3().setFromObject(o);
        const size = box.getSize(new THREE.Vector3());
        const flame = makeFlame(Math.max(size.x, size.z), size.y, time, ++flames);
        flame.position.set((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2);
        swap.set(o, flame);
        return;
      }
      if (!o.geometry.hasAttribute('uv1')) return;
      if (!baked.has(material)) {
        const copy = material.clone();
        useLightmaps(copy, rig);
        baked.set(material, copy);
      }
      o.material = baked.get(material)!;
    });
    for (const [old, flame] of swap) {
      old.visible = false;
      scene.add(flame);
    }
    scene.add(gltf.scene);
    scene.add(makeOutside(role, forest));
    if (role === 'kitchen') trimWindowSides(gltf.scene);

    info = roomInfo;
    const [x, , z] = roomInfo.spawn.position;
    feet.set(x, 0, z);
    yaw = roomInfo.spawn.yaw;
    ambience();
    // This game's answers are drawn into the room, so it can only be furnished once they are known.
    const state = waiting ?? (await firstState);
    if (disposed) return;
    room = role === 'kitchen' ? makeKitchen(gltf.scene, light, state.breakers.puzzle) : makeLiving(gltf.scene, light, state.breakers.puzzle);
    const holding = () => level?.holding() ?? null;
    const lamplight = lampLight(role, light);
    decorate({ role, oven: state.oven.puzzle, scene, room: gltf.scene, addTarget, addSpot, reads, marks: state.photos.puzzle.marks });
    const cupboard = role === 'kitchen' ? createCupboard({ lamplight, scene, room: gltf.scene, audio, puff: puff(), addTarget, addSpot, onIntent, say }, state) : null;
    const desk = role === 'living' ? createDesk({ scene, room: gltf.scene, audio, addTarget, addSpot, onIntent, reads, hasKey: () => holding() === 'deskKey', block: (rect) => info!.colliders.push(rect) }, state) : null;
    icing = createIcing({ lamplight, role, scene, room: gltf.scene, audio, addTarget, addSpot, onIntent, onArm: (arm) => void (!watching && onArm?.(arm)), say, pull, lean: leanTo }, state);
    const ending = createEnding({ cakeTop: icing.top, role, scene, audio, puff: puff(), time, addTarget, addSpot, onIntent, grab, holding, setDown: () => level?.setDown(), reads, ...(desk ? { frame: desk.lastFrame } : {}) }, state);
    level = createLevel({ lamplight, role, cakeReady: ending.ready, scene, camera, audio, puff: puff(), time, addTarget, addSpot, onIntent, reads, say, touch: usingTouch, homes: cupboard ? { deskKey: cupboard.keyHook, candles: ending.candleHome! } : {} }, state);
    for (const part of [cupboard, desk, ending]) if (part) parts.push(part);
    parts.push(
      createMixing({ lamplight, role, puzzle: state.mixing.puzzle, scene, room: gltf.scene, audio, puff: puff(), addTarget, addSpot, onIntent, reads, say }),
      icing,
      createOven({ lamplight, role, puzzle: state.oven.puzzle, scene, audio, puff: puff(), addTarget, addSpot, onIntent, reads, grab }),
      createFellows({ lamplight, role, puzzle: state.fellows.puzzle, scene, room: gltf.scene, audio, puff: puff(), addTarget, addSpot, onIntent, reads, say }),
    );
    opening = createOpening({ role, puzzle: state.opening.puzzle, scene, room: gltf.scene, audio, puff: puff(), addTarget, onIntent, onToggleMute: () => onToggleMute?.(), addSpot, hasKey: () => holding() === 'key' });
    if (muted) opening.setMuted(true);
    if (waiting) {
      level.apply(waiting, true);
      for (const part of parts) part.apply(waiting, true);
      opening.apply(waiting.opening, true);
      room.apply(waiting.breakers, null);
      shown = waiting.breakers;
      waiting = null;
    }
    if (seenEarly) showSeen(seenEarly);
    root.dataset.ready = 'true';
    loading.classList.add('off');
  };

  // --- reflections: the room photographs itself whenever its lights have changed ---
  const reflections = createReflections(renderer, scene, role === 'kitchen' ? vec(0.4, 1.5, 0) : vec(0.6, 1.5, -0.6));
  /** Once when most of the change has happened, and once when the slowest lamp is done. */
  let reflectAt: number[] = [];
  const relight = () => (reflectAt = [time.value + 1.1, time.value + 4.5]);
  let litBy = '';
  /** Things that fade in and out. Fully faded they would still cost as much to draw as the rest. */
  const faders: { it: THREE.Object3D; material: THREE.Material }[] = [];
  /** The first frame, still behind the loading screen: whatever can be got ready now cannot stutter later. */
  const prepare = () => {
    scene.traverse((it) => {
      const { material } = it as THREE.Mesh;
      if (material && !Array.isArray(material) && material.transparent && material.opacity === 0 && it.layers.mask === 1) faders.push({ it, material });
    });
    reflections.take();
    renderer.setRenderTarget(picture.target);
    renderer.compile(scene, camera);
    renderer.setRenderTarget(null);
  };
  let prepared = false;

  // A phone may take the graphics away while the game is in the background. The room itself is safe.
  renderer.domElement.addEventListener('webglcontextlost', () => {
    if (disposed) return;
    light(loading, 'Tap to come back in');
    loading.classList.remove('off');
    loading.style.pointerEvents = 'auto';
    loading.onclick = () => location.reload();
  });

  // --- frame ----------------------------------------------------------------
  let quality = 0;
  const resize = () => {
    const w = Math.max(1, root.clientWidth);
    const h = Math.max(1, root.clientHeight);
    quality = sharpness.value;
    renderer.setPixelRatio(quality);
    renderer.setSize(w, h, false);
    picture.setSize(Math.floor(w * quality), Math.floor(h * quality));
    camera.aspect = w / h;
  };
  const observer = new ResizeObserver(resize);
  observer.observe(root);

  /** Watching: the player's camera, widened where this view is narrower than theirs, so little is cut off at the sides. */
  const follow = (pose: Pose | null) => {
    if (!pose) return;
    camera.position.fromArray(pose.position);
    camera.rotation.set(pose.pitch, pose.yaw, 0);
    const narrower = Math.max(1, (0.75 * pose.aspect) / camera.aspect);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(pose.fov / 2)) * narrower));
    camera.updateProjectionMatrix();
  };
  /** Draws a few frames even while hidden, so that switching to it later does not stutter. */
  const WARM_FRAMES = 10;
  let warmth = 0;

  let last = performance.now();
  let frame = 0;
  const forward = new THREE.Vector3();
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    if (film === 'away') return;
    // The half of a shared page nobody is using draws less often.
    if (watching ? !visible && warmth > WARM_FRAMES : active !== id && ++frame % (sharpness.lowered ? 6 : 3) !== 0) return;
    const real = (now - last) / 1000;
    // The unused half may be drawn as seldom as five times a second, and still has to keep time.
    const dt = Math.min(real, watching || active === id ? 0.1 : 0.25);
    last = now;
    if (!room) return;
    if (watching) warmth++;
    time.value += dt;
    const walking = fingers.stick.x || fingers.stick.y || [...keys].some((k) => /^(Key[WASD]|Arrow)/.test(k));
    if (walking && active === id && !pulling) stand();
    if (active === id && !film) walk(dt);
    if (fingers.stick.x || fingers.stick.y) {
      taught.add('walk');
      root.classList.remove('new');
    }
    const wide = camera.aspect < 1 ? 74 : 62;
    camera.fov = ease(camera.fov, zoomed ? 26 : wide, 11, dt);
    camera.updateProjectionMatrix();
    camera.position.set(feet.x, EYE + Math.sin(bob * 8.7) * 0.012, feet.z);
    lean = ease(lean, spot ? 1 : 0, 9, dt);
    camera.position.lerp(eyeAt, lean);
    const part = 1 - Math.exp(-10 * dt);
    yaw += turn.yaw * part;
    pitch += turn.pitch * part;
    turn.yaw -= turn.yaw * part;
    turn.pitch -= turn.pitch * part;
    camera.rotation.set(pitch, yaw, 0);
    if (film) {
      const pose = film();
      [yaw, pitch] = [pose.yaw, pose.pitch]; // for whoever watches
      follow(pose);
    } else if (watching) follow(watching.pose());
    camera.updateMatrixWorld();
    camera.getWorldDirection(forward);
    audio.setListener(camera.position, forward);

    const previous = hovered;
    if (!pulling) hovered = !watching && !film && sheet.hidden && !editor && (active === id || !drag) ? aim() : null;
    if (hovered !== previous) {
      if (hovered && active === id) audio.play('hover');
      if (!hovered && !fingers.holding()) releaseHold();
      dot.classList.toggle('on', hovered !== null);
      if (previous) previous.hit.userData.pointed = false;
      if (hovered) hovered.hit.userData.pointed = true;
      const prompt = hovered?.prompt() ?? '';
      // Holding looks like any other press, so its words come back every time. An answer still being read may finish.
      if (isHeld(prompt) && active === id) {
        clearTimeout(promptTimer);
        nameTag.set(prompt);
      } else if (isHeld(nameTag.text)) nameTag.set('');
      renderer.domElement.style.cursor = hovered ? 'pointer' : '';
    }
    if (usingTouch()) {
      const can = active === id && sheet.hidden && !editor && (near() || spotAt() !== null || level?.canRead() === true);
      closer.classList.toggle('on', can);
      const words = near() ? 'Step back' : 'Look closer';
      if (can && closer.textContent !== words) closer.textContent = words;
    }
    highlight.show([hovered?.hit ?? null, touched?.hit ?? null]);
    highlight.update(dt, camera);
    room.update(dt, time.value);
    opening?.update(dt, time.value);
    level?.update(dt, time.value, near());
    for (const part of parts) part.update(dt, time.value);
    if (!prepared) {
      prepared = true;
      prepare();
      relight(); // the fire has only just been lit
    }
    if (time.value >= reflectAt[0]!) {
      reflections.begin();
      reflectAt.shift();
    }
    for (const { it, material } of faders) it.layers.mask = material.opacity > 0.001 ? 1 : 0;
    reflections.update();
    if (quality !== sharpness.value) resize();
    picture.render();

    // Trade sharpness for smoothness on slower machines.
    if (active === id ? document.hasFocus() : watching && visible) {
      // Phones saving battery draw 30 frames a second however little there is to do.
      sharpness.frame(real * 1000, usingTouch() ? 37 : 26);
    }
  });

  // For the browser test, which has to point the camera at things. Not in the published game.
  if (import.meta.env.DEV)
    Object.assign(root, {
      cabin: {
        stand(x: number, z: number, at: [number, number, number]) {
          feet.set(x, 0, z);
          yaw = Math.atan2(x - at[0], z - at[2]);
          pitch = Math.atan2(at[1] - EYE, Math.hypot(at[0] - x, at[2] - z));
        },
        free,
        feet: () => [feet.x, feet.z, yaw, pitch],
        /** Where a target is on the screen, for the touch test. */
        where(index: number) {
          const p = targets[index]!.hit.getWorldPosition(new THREE.Vector3()).project(camera);
          const box = renderer.domElement.getBoundingClientRect();
          return [box.left + ((p.x + 1) / 2) * box.width, box.top + ((1 - p.y) / 2) * box.height];
        },
        hovered: () => (hovered ? targets.indexOf(hovered) : -1),
        prompts: () => targets.map((t) => t.prompt()),
        press: (prompt: string) => targets.find((t) => t.prompt() === prompt)!.press(),
        seen: () => lastSeen.seen,
        /** How many layers of light a target gets: 0 would mean it cannot be told from the rest. */
        warm(index: number) {
          highlight.show([targets[index]!.hit]);
          return highlight.count().at(-1);
        },
        info: () => renderer.info.render,
        scene,
        opening: () => opening,
        breakers: () => shown,
        intent: onIntent,
        /** What could be pressed from here, by the size of its box: the browser test finds things that way. */
        targets: () => targets.map((t) => ({ size: Object.values((t.hit.geometry as THREE.BoxGeometry).parameters).slice(0, 3), at: t.hit.getWorldPosition(new THREE.Vector3()).toArray(), on: t.hit.layers.isEnabled(0), prompt: t.prompt() })),
      },
    });

  load().catch((error) => {
    console.error(error);
    light(loading, 'The cabin could not be loaded. Please reload the page.');
  });

  return {
    applyState(state, { initial }) {
      const { breakers } = state;
      if (!room) {
        waiting = state;
        arrived(state);
        return;
      }
      level?.apply(state, initial);
      for (const part of parts) part.apply(state, initial);
      ring.dataset.partner = String(state.oven.holding[otherRole(role)] || state.ending.blowing[otherRole(role)]);
      opening?.apply(state.opening, initial);
      room.apply(breakers, initial ? null : shown);
      shown = breakers;
      root.dataset.solved = String(breakers.solved);
      const now = lighting(state);
      if (now !== litBy) relight();
      litBy = now;
    },
    setArm: (arm) => icing?.setArm(arm),
    setMuted(now) {
      muted = now;
      opening?.setMuted(now);
    },
    getPose: (): Pose => ({ position: camera.position.toArray(), yaw, pitch, fov: camera.fov, aspect: camera.aspect }),
    /** A new object only when something in it changed. */
    getSeen(): Seen {
      const seen: Seen = { note, page: openPage, ...level?.view() };
      for (const part of parts) Object.assign(seen, part.view?.());
      const text = JSON.stringify(seen);
      if (text !== lastSeen.text) lastSeen = { text, seen };
      return lastSeen.seen;
    },
    setSeen(seen) {
      if (room) showSeen(seen);
      else seenEarly = seen;
    },
    film(camera) {
      if (camera === film) return;
      if (!film) home = [yaw, pitch];
      film = camera;
      root.classList.toggle('filmed', camera !== null);
      if (camera) {
        keys.clear();
        fingers.drop();
        releaseHold();
        closeSheet();
        stand();
        if (camera !== 'away') activate(id);
      } else {
        last = performance.now();
        [yaw, pitch] = home;
      }
      audio.setActive(camera !== 'away' && (watching ? visible : active === id));
    },
    show(now) {
      visible = now;
      sharpness.restart();
      syncActive();
    },
    dispose() {
      disposed = true;
      renderer.setAnimationLoop(null);
      observer.disconnect();
      listeners.delete(syncActive);
      highlight.dispose();
      offSettings();
      offTouch();
      full.dispose();
      fingers.dispose();
      window.removeEventListener('mouseup', onButtonUp);
      if (active === id) active = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      for (const event of ['pointerup', 'keydown']) window.removeEventListener(event, wake);
      document.removeEventListener('pointerlockchange', onLock);
      clearTimeout(helpTimer);
      audio.dispose();
      reflections.dispose();
      picture.dispose();
      renderer.dispose();
      renderer.forceContextLoss(); // browsers allow only a few at once, and phones have little memory
      root.remove();
    },
  };
};

/** The live colour and strength of one baked light group. */
class Weight extends THREE.Vector3 {
  setRGBLike(r: number, g: number, b: number, strength: number) {
    return this.set(r * strength, g * strength, b * strength);
  }
}

let puffTexture: THREE.Texture | null = null;
function puff(): THREE.Texture {
  if (puffTexture) return puffTexture;
  const el = document.createElement('canvas');
  el.width = el.height = 64;
  const c = el.getContext('2d')!;
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,.9)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return (puffTexture = new THREE.CanvasTexture(el));
}
