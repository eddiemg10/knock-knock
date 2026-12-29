import * as THREE from 'three';
import type { Fellow, FellowsPuzzle, GameState, Intent, Role } from '../core/types';
import { target } from '../puzzles/fellows';
import type { CabinAudio } from './audio';
import { paper } from './ink';
import { flat } from './level';
import { box, lit, oakFrom, planed, rounded, shadow, texture, warm, type AddTarget, type Facing, type Spot } from './opening';

/**
 * Puzzle 6 in 3D: granny's little fellows. The kitchen has them on a rack of
 * spice jars, one shelf for each round; the ones whose turn it isn't have their
 * backs turned. The living room has them on tiles in a small wall cabinet.
 */
interface Deps {
  role: Role;
  puzzle: FellowsPuzzle;
  scene: THREE.Scene;
  room: THREE.Object3D;
  audio: CabinAudio;
  puff: THREE.Texture;
  addTarget: AddTarget;
  addSpot(at: THREE.Vector3, w: number, h: number, facing: Facing, rise?: number): Spot;
  onIntent(intent: Intent): void;
  say(text: string): void;
}
type C = CanvasRenderingContext2D;
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const INK = '#2c2320';

const line = (c: C, d: string, fill: string | null = null) => {
  const p = new Path2D(d);
  if (fill) {
    c.fillStyle = fill;
    c.fill(p);
  }
  c.stroke(p);
};
const round = (c: C, x: number, y: number, rx: number, ry: number, fill: string | null) => {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, 7);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  c.stroke();
};
const WASH = '#e3cfa6';

/** Body outline, where its head ends, how wide it is at the arms, and where its face is. */
const BODY = [
  { d: 'M50 38 Q82 38 82 62 Q82 88 50 88 Q18 88 18 62 Q18 38 50 38Z', top: 38, arm: 32, armY: 64, eyes: 56 },
  { d: 'M50 34 Q64 34 65 48 Q66 56 78 66 Q86 88 50 88 Q14 88 22 66 Q34 56 35 48 Q36 34 50 34Z', top: 34, arm: 27, armY: 66, eyes: 48 },
  { d: 'M50 28 Q66 28 66 44 L66 74 Q66 89 50 89 Q34 89 34 74 L34 44 Q34 28 50 28Z', top: 28, arm: 16, armY: 62, eyes: 45 },
] as const;

const HAT: readonly ((c: C) => void)[] = [
  (c) => line(c, 'M50 0 C50 -14 66 -16 66 -8 C66 0 54 -1 56 -8 C57 -12 61 -11 61 -8'), // one curl
  (c) => {
    line(c, 'M44 1 Q42 -12 34 -18 M56 1 Q58 -12 66 -18');
    round(c, 33, -20, 3.4, 3.4, INK);
    round(c, 67, -20, 3.4, 3.4, INK);
  },
  (c) => {
    line(c, 'M27 0 Q28 -22 50 -23 Q72 -22 73 0 Q50 7 27 0Z', '#b06a4a'); // mushroom cap
    for (const [x, y, r] of [[40, -10, 3.6], [55, -14, 3], [61, -5, 2.8]] as const) round(c, x, y, r, r, '#f4ead2');
  },
  (c) => {
    line(c, 'M31 2 Q32 -12 50 -13 Q68 -12 69 2Z', '#8ba0a0'); // teapot lid
    line(c, 'M27 2 L73 2');
    round(c, 50, -18, 4.6, 4.6, '#8ba0a0');
  },
  (c) => {
    line(c, 'M39 1 L39 -21 L61 -21 L61 1Z', INK); // tiny top hat
    line(c, 'M30 1 L70 1');
    c.strokeStyle = '#d9c08a';
    line(c, 'M41 -5 L59 -5');
    c.strokeStyle = INK;
  },
];
const EYES: readonly ((c: C) => void)[] = [
  (c) => {
    round(c, 0, 0, 10, 10, '#fffaf0');
    round(c, 1.5, 1, 3.6, 3.6, INK);
  },
  (c) => [-8, 8].forEach((x) => (round(c, x, 0, 6, 6.6, '#fffaf0'), round(c, x + 1, 1, 2, 2, INK))),
  (c) => [[-10.5, 1], [0, -5], [10.5, 1]].forEach(([x, y]) => (round(c, x!, y!, 5, 5.4, '#fffaf0'), round(c, x! + 0.6, y! + 0.8, 1.7, 1.7, INK))),
  (c) => line(c, 'M-13 0 Q-8 6 -3 0 M3 0 Q8 6 13 0'), // closed
];
/** Drawn from the raised right hand. */
const HOLDS: readonly (((c: C) => void) | null)[] = [
  (c) => {
    line(c, 'M0 8 L0 -14');
    round(c, 0, -21, 5.5, 8, '#c9b48a'); // spoon
  },
  (c) => {
    line(c, 'M0 8 L0 -28'); // umbrella
    line(c, 'M-17 -19 Q-15 -37 0 -38 Q15 -37 17 -19 Q11 -24 6 -19 Q0 -24 -6 -19 Q-11 -24 -17 -19Z', '#6f8f86');
  },
  (c) => line(c, 'M-5 -20 L6 -20 L6 -2 Q8 4 14 6 Q17 12 10 13 Q-2 14 -5 2Z M-5 -14 L6 -14', '#b98a5e'), // sock
  (c) => {
    line(c, 'M0 4 Q5 -6 0 -15'); // balloon
    round(c, 0, -29, 11, 13, '#c0673f');
    line(c, 'M-3 -14 L3 -14 L0 -17Z', '#c0673f');
  },
  null, // both arms in the air
];

/** One fellow in a box `size` wide, centred on (x, y). Every trait is a shape, never only a colour. */
export function drawFellow(c: C, f: Fellow, x: number, y: number, size: number) {
  const body = BODY[f.body]!;
  c.save();
  c.translate(x, y);
  c.scale(size / 122, size / 122);
  c.translate(-52, -46);
  c.lineJoin = c.lineCap = 'round';
  c.lineWidth = 3.2;
  c.strokeStyle = INK;
  line(c, 'M42 86 L40 99 L33 100 M58 86 L60 99 L67 100');
  const left = 50 - body.arm;
  const right = 50 + body.arm;
  const thing = HOLDS[f.holds];
  if (thing) {
    line(c, `M${left} ${body.armY} Q${left - 9} ${body.armY + 4} ${left - 10} ${body.armY + 14}`);
    line(c, `M${right} ${body.armY} Q${right + 11} ${body.armY + 4} ${right + 13} ${body.armY - 8}`);
  } else {
    line(c, `M${left} ${body.armY} Q${left - 14} ${body.armY - 10} ${left - 11} ${body.armY - 32} m-5 -4 l5 4 l3 -6`);
    line(c, `M${right} ${body.armY} Q${right + 14} ${body.armY - 10} ${right + 11} ${body.armY - 32} m5 -4 l-5 4 l-3 -6`);
  }
  line(c, body.d, WASH);
  c.save();
  c.translate(0, body.top + 2);
  HAT[f.hat]!(c);
  c.restore();
  c.save();
  c.translate(50, body.eyes);
  EYES[f.eyes]!(c);
  c.restore();
  line(c, `M43 ${body.eyes + 17} Q50 ${body.eyes + 23} 57 ${body.eyes + 17}`);
  if (thing) {
    c.save();
    c.translate(right + 13, body.armY - 8);
    thing(c);
    c.restore();
  }
  c.restore();
}

const portrait = (f: Fellow, w: number, h: number, wear = 0.2) =>
  texture(w, h, (c) => {
    paper(c, w, h, '#f1e6ca', wear);
    drawFellow(c, f, w / 2, h / 2, Math.min(w, h) * 0.94);
  });

/** Something that gets a little life when it is right, and shakes its head when it is wrong. */
interface Alive { cheer: number; refuse: number }
const calm = (it: Alive, dt: number) => {
  it.cheer = Math.max(0, it.cheer - dt * 0.55);
  it.refuse = Math.max(0, it.refuse - dt * 1.1);
};

export function createFellows(deps: Deps) {
  return deps.role === 'kitchen' ? jars(deps) : tiles(deps);
}

/** The west wall, south of the window. Left is left for someone looking at it. */
const RACK = vec(-2.335, 1.5, 1.12);
const JAR_R = 0.044;

function jars({ puzzle, scene, room, audio, puff, addTarget, addSpot, onIntent, say }: Deps) {
  const oak = oakFrom(room);
  const brass = warm(0xb08d57, 0.08, 0.32, 0.85);
  const china = warm(0xd9d2c0, 0.03, 0.35);
  const rack = new THREE.Group();
  rack.position.copy(RACK);
  rack.rotation.y = Math.PI / 2;
  scene.add(rack);
  rack.updateMatrixWorld(true);
  const W = 0.8;
  const SHELVES = [0.2, -0.04, -0.28];
  for (const y of SHELVES) rack.add(planed(rounded(W, 0.018, 0.12, 0.003, oak, 0, y, 0)), box(W - 0.03, 0.005, 0.005, brass, 0, y + 0.02, 0.057));
  for (const x of [-W / 2, W / 2]) rack.add(planed(rounded(0.018, 0.72, 0.125, 0.003, oak, x, 0.03, 0)));
  rack.add(planed(rounded(W + 0.018, 0.018, 0.125, 0.003, oak, 0, 0.385, 0)));
  const back = shadow(W, 0.72, 0.03, 0.5);
  back.position.set(0.01, 0.02, -0.0615);
  rack.add(back);

  let state: GameState | null = null;
  type Jar = Alive & { group: THREE.Group; lid: THREE.Group; round: number; index: number; hit: THREE.Object3D; home: THREE.Vector3 };
  const all: Jar[] = [];
  let pressed: Jar | null = null;
  const profile = ([[0, 0], [0.04, 0], [JAR_R, 0.005], [JAR_R, 0.105], [0.038, 0.116], [0.034, 0.12], [0.034, 0.126]] as const).map(([x, y]) => new THREE.Vector2(x, y));
  const shape = new THREE.LatheGeometry(profile, 40);
  const label = new THREE.CylinderGeometry(JAR_R + 0.0006, JAR_R + 0.0006, 0.092, 24, 1, true, -1.08, 2.16);
  const cork = warm(0x9a7348, 0.05, 0.9);
  const lineup = [...puzzle.rounds.map((round) => round.jars), puzzle.last.jars];
  lineup.forEach((list, round) => {
    list.forEach((fellow, index) => {
      const home = vec((index - (list.length - 1) / 2) * (list.length > 4 ? 0.124 : 0.165), SHELVES[round]! + 0.009, 0.002);
      const group = new THREE.Group();
      group.position.copy(home);
      const lid = new THREE.Group();
      lid.position.y = 0.124;
      const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.033, 0.02, 32), cork);
      plug.position.y = 0.008;
      lid.add(plug);
      group.add(new THREE.Mesh(shape, china), new THREE.Mesh(label, lit(portrait(fellow, 384, 384, 0.12), 0.09)).translateY(0.056), lid);
      const cast = flat(shadow(0.07, 0.07, 0.014, 0.6), 0, 0.001, 0);
      group.add(cast);
      rack.add(group);
      const at = rack.localToWorld(home.clone().add(vec(0, 0.07, 0.01)));
      const hit = addTarget(at, [0.1, 0.15, list.length > 4 ? 0.112 : 0.14], 'Open this one', () => {
        pressed = all.find((jar) => jar.hit === hit) ?? null;
        onIntent({ type: 'jar/pick', index });
      });
      hit.layers.set(1);
      addSpot(at, 0.17, 0.17, 'east');
      all.push({ group, lid, round, index, hit, home, cheer: 0, refuse: 0 });
    });
    // Close enough to see a whole shelf at once.
    addSpot(rack.localToWorld(vec(0, SHELVES[round]! + 0.075, 0.05)), W * 0.95, 0.2, 'east');
  });

  const dust = Array.from({ length: 26 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, opacity: 0, color: 0xf4efe4 }));
    s.visible = false;
    scene.add(s);
    return s;
  });
  let burst = { at: vec(0, 0, 0), since: -1, salt: false };
  let clock = 0;
  const turn = (jar: Jar) => (state && state.mixing.solved && state.fellows.round >= jar.round ? 0 : Math.PI);
  const salt = () => all.find((jar) => state && jar.round === 2 && jar.index === target(state.fellows))!;

  return {
    apply(next: GameState, initial: boolean) {
      const last = initial ? null : state;
      state = next;
      const { fellows, mixing } = next;
      for (const jar of all) {
        jar.hit.layers.set(mixing.solved && fellows.round === 2 && jar.round === 2 && !fellows.solved ? 0 : 1);
        if (!last) jar.group.rotation.y = turn(jar);
      }
      if (!last) return;
      if (!last.mixing.solved && mixing.solved) audio.play('hover', { position: RACK, gain: 1.2 });
      if (fellows.tries > last.fellows.tries) {
        const right = fellows.round > last.fellows.round;
        for (const jar of all) if (jar.round === last.fellows.round) jar[right ? 'cheer' : 'refuse'] = 1;
        audio.play(right ? 'solved' : 'paper_put', { position: RACK, gain: right ? 0.7 : 0.9 });
      }
      const wrong = fellows.sneezes > last.fellows.sneezes;
      if (wrong || (fellows.solved && !last.fellows.solved)) {
        // The rules only count sneezes, so a wrong jar is the one last pressed.
        const it = (wrong && pressed) || salt();
        it.refuse = wrong ? 1 : 0;
        it.cheer = wrong ? 0 : 1;
        burst = { at: it.group.getWorldPosition(vec(0, 0, 0)).add(vec(0.03, 0.14, 0)), since: clock, salt: !wrong };
        audio.play(wrong ? 'paper_put' : 'solved', { position: RACK, rate: wrong ? 0.55 : 1, gain: 1.2 });
        if (!wrong) window.setTimeout(() => say('Salt!'), 900);
      }
    },
    update(dt: number, now: number) {
      clock = now;
      for (const jar of all) {
        calm(jar, dt);
        const chosen = state?.fellows.solved && jar === salt();
        const { group, lid } = jar;
        group.rotation.y = THREE.MathUtils.damp(group.rotation.y, turn(jar), 3.2 + jar.index * 0.35, dt);
        group.rotation.z = Math.sin(now * 9 + jar.index) * 0.11 * Math.min(1, jar.cheer * 2);
        group.position.copy(jar.home);
        group.position.y += Math.abs(Math.sin(now * 7 + jar.index * 0.8)) * 0.02 * Math.min(1, jar.cheer * 2);
        group.position.x += Math.sin(now * 26) * 0.007 * jar.refuse;
        if (chosen) group.position.z += 0.035;
        const open = Math.max(jar.refuse, chosen ? 1 : 0);
        lid.position.set(open * 0.012, 0.124 + open * 0.05, 0);
        lid.rotation.z = -open * 0.5;
      }
      dust.forEach((s, k) => {
        const t = (now - burst.since - (k % 9) * (burst.salt ? 0.1 : 0.02)) / (burst.salt ? 1.5 : 1.3);
        s.visible = burst.since >= 0 && t > 0 && t < 1;
        if (!s.visible) return;
        const a = k * 2.4;
        const out = 1 - (1 - t) ** 2;
        const wide = burst.salt ? 0.07 : 0.22;
        s.position.copy(burst.at).add(vec(out * wide * (0.7 + (k % 4) * 0.25), burst.salt ? 0.14 * t - 0.42 * t * t : out * 0.1 * Math.sin(a) + 0.04, Math.cos(a) * out * wide));
        s.scale.setScalar(burst.salt ? 0.014 : 0.05 + out * 0.2);
        s.material.opacity = (burst.salt ? 0.95 : 0.16) * (1 - t);
      });
    },
  };
}

/** The south wall, in the corner by the window. */
const CABINET = vec(-2.05, 1.45, 2.42);
const TILE = 0.128;

function tiles({ puzzle, scene, room, audio, puff, addTarget, addSpot, onIntent }: Deps) {
  const oak = oakFrom(room);
  const brass = warm(0xb08d57, 0.08, 0.32, 0.85);
  const green = warm(0x2f4238, 0.18, 0.4);
  const cream = warm(0xe6dcc6, 0.1, 0.8);
  const W = 0.68;
  const H = 0.78;
  const D = 0.13;
  const cabinet = new THREE.Group();
  cabinet.position.copy(CABINET);
  cabinet.rotation.y = Math.PI;
  scene.add(cabinet);
  cabinet.updateMatrixWorld(true);
  cabinet.add(rounded(W, H, 0.012, 0.003, green, 0, 0, -D / 2 + 0.006));
  for (const y of [-H / 2, H / 2]) cabinet.add(planed(rounded(W + 0.02, 0.018, D, 0.003, oak, 0, y, 0)));
  for (const x of [-W / 2, W / 2]) cabinet.add(planed(rounded(0.018, H, D, 0.003, oak, x, 0, 0)));
  const cast = shadow(W, H, 0.03, 0.55);
  cast.position.set(0.012, -0.02, -D / 2 - 0.013);
  cabinet.add(cast);
  const ledge = planed(rounded(W - 0.03, 0.014, 0.075, 0.003, oak, 0, -0.355, -0.012));
  const rim = box(W - 0.03, 0.003, 0.004, brass, 0, -0.175, -0.05);
  cabinet.add(ledge, rim);

  const doors = [-1, 1].map((side) => {
    const door = new THREE.Group();
    door.position.set((side * W) / 2, 0, D / 2 + 0.002);
    const w = W / 2 - 0.003;
    door.add(rounded(w, H - 0.004, 0.016, 0.003, green, (-side * w) / 2, 0, 0.008), rounded(w - 0.07, H - 0.08, 0.005, 0.002, warm(0x3a5145, 0.2, 0.4), (-side * w) / 2, 0, 0.0185));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.011, 20, 14), brass);
    knob.position.set(-side * (w - 0.026), 0, 0.03);
    door.add(knob);
    if (side < 0) door.add(box(0.018, H - 0.004, 0.004, green, w, 0, 0.002)); // covers the gap
    cabinet.add(door);
    return { door, side };
  });
  addSpot(cabinet.localToWorld(vec(0, 0, D / 2)), W * 1.05, H * 1.05, 'north');

  let state: GameState | null = null;
  type Tile = Alive & { group: THREE.Group; round: number; index: number; home: THREE.Vector3; to: THREE.Vector3; hit: THREE.Object3D };
  const all: Tile[] = [];
  /** How many tiles lie side by side in each round. */
  const COLS = [3, 4];
  const slotX = (n: number, i: number) => (i - (n - 1) / 2) * 0.156;
  puzzle.rounds.forEach(({ tiles: list }, round) => {
    const cols = COLS[round]!;
    list.forEach((fellow, index) => {
      const home = vec(((index % cols) - (cols - 1) / 2) * 0.156, 0.305 - Math.floor(index / cols) * 0.158, -0.036);
      const group = new THREE.Group();
      const face = lit(portrait(fellow, 320, 320, 0.14), 0.15);
      group.add(box(TILE, TILE, 0.011, [cream, cream, cream, cream, face, cream]));
      const under = shadow(TILE, TILE, 0.012, 0.5);
      under.position.set(0.004, -0.006, -0.0095);
      group.add(under);
      group.position.copy(home);
      cabinet.add(group);
      const hit = addTarget(cabinet.localToWorld(home.clone().setZ(-0.02)), [TILE + 0.014, TILE + 0.014, 0.05], 'Put this one in the tray', () => choose(index));
      all.push({ group, round, index, home, to: home.clone(), hit, cheer: 0, refuse: 0 });
    });
  });
  const slots = puzzle.rounds.map(({ jars: list }, round) =>
    list.map((_, slot) => {
      const x = slotX(list.length, slot);
      const group = new THREE.Group();
      group.position.set(x, -0.272, -0.049);
      const w = TILE + 0.012;
      for (const [dx, dy, bw, bh] of [[0, w / 2, w, 0.0025], [0, -w / 2, w, 0.0025], [-w / 2, 0, 0.0025, w], [w / 2, 0, 0.0025, w]] as const) group.add(box(bw, bh, 0.002, brass, dx, dy, 0));
      cabinet.add(group);
      const hit = addTarget(cabinet.localToWorld(vec(x, -0.272, -0.015)), [w, w, 0.05], 'Take it out', () => {
        if (state?.fellows.tray[slot] === null) return;
        audio.play('paper_pick', { position: CABINET });
        onIntent({ type: 'tray/lay', slot, tile: null });
      });
      return { group, hit, round };
    }),
  );

  /** The next empty place, left to right. A full tray tries itself. */
  const choose = (tile: number) => {
    if (!state) return;
    const { tray } = state.fellows;
    const slot = tray.indexOf(null);
    if (slot < 0) return;
    audio.play('paper_put', { position: CABINET });
    const full = tray.filter((t) => t === null).length === 1;
    onIntent({ type: 'tray/lay', slot, tile });
    if (full) onIntent({ type: 'tray/try' });
  };

  // The last round: one drawing, pinned to the back.
  const sheetMap = texture(560, 640, (c) => paper(c, 560, 640));
  const sheet = new THREE.Group();
  sheet.add(box(0.42, 0.48, 0.0015, [cream, cream, cream, cream, lit(sheetMap, 0.16), cream]));
  const sheetCast = shadow(0.42, 0.48, 0.014, 0.5);
  sheetCast.position.set(0.005, -0.008, -0.003);
  const pin = new THREE.Mesh(new THREE.SphereGeometry(0.008, 16, 12), brass);
  pin.position.set(0, 0.22, 0.004);
  sheet.add(sheetCast, pin);
  sheet.position.set(0, 0, -0.045);
  cabinet.add(sheet);
  let drawn = -1;
  let flip = 0;
  const drawSheet = () => {
    if (!state) return;
    const which = target(state.fellows);
    if (which === drawn) return;
    drawn = which;
    const c = (sheetMap.image as HTMLCanvasElement).getContext('2d')!;
    paper(c, 560, 640);
    drawFellow(c, puzzle.last.jars[which]!, 280, 330, 500);
    sheetMap.needsUpdate = true;
  };

  const sneeze = Array.from({ length: 12 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, opacity: 0, color: 0xf2ebdc }));
    s.visible = false;
    scene.add(s);
    return s;
  });
  let puffed = -1;
  let clock = 0;
  let open = 0;
  const ready = () => state !== null && state.mixing.solved;

  const settle = () => {
    if (!state) return;
    const { round, tray } = state.fellows;
    // The ones who got it right have the cabinet to themselves until they have finished waving.
    const waving = all.some((tile) => tile.cheer > 0);
    for (const tile of all) {
      if (tile.cheer > 0) {
        tile.hit.layers.set(1);
        continue;
      }
      const now = tile.round === round && !waving;
      const slot = now ? tray.indexOf(tile.index) : -1;
      tile.to.copy(tile.home);
      if (slot >= 0) tile.to.set(slotX(tray.length, slot), -0.272, -0.03);
      tile.group.visible = now;
      tile.hit.layers.set(ready() && now && slot < 0 ? 0 : 1);
    }
    for (const row of slots) row.forEach(({ group, hit, round: r }, slot) => {
      group.visible = r === round && !waving;
      hit.layers.set(ready() && r === round && !waving && tray[slot] !== null ? 0 : 1);
    });
    ledge.visible = rim.visible = round < 2 || waving;
    sheet.visible = round === 2 && !waving;
  };

  return {
    apply(next: GameState, initial: boolean) {
      const last = initial ? null : state;
      state = next;
      const { fellows } = next;
      if (last && fellows.tries > last.fellows.tries) {
        const right = fellows.round > last.fellows.round;
        // By now the tray already belongs to the next round, so ask the last state who was in it.
        for (const tile of all) if (tile.round === last.fellows.round && last.fellows.tray.includes(tile.index)) tile[right ? 'cheer' : 'refuse'] = 1;
        audio.play(right ? 'solved' : 'paper_put', { position: CABINET, gain: 0.9, rate: right ? 1 : 0.7 });
      }
      if (last && fellows.sneezes > last.fellows.sneezes) {
        flip = 1;
        puffed = clock;
        audio.play('paper_pick', { position: CABINET, rate: 0.8 });
      }
      if (last && fellows.solved && !last.fellows.solved) audio.play('solved', { position: CABINET });
      if (last && !last.mixing.solved && next.mixing.solved) audio.play('switch_off', { position: CABINET, rate: 0.7 });
      if (!last) open = next.mixing.solved ? 1 : 0;
      if (!flip) drawSheet();
      settle();
      if (!last) for (const tile of all) tile.group.position.copy(tile.to);
    },
    update(dt: number, now: number) {
      clock = now;
      open = THREE.MathUtils.damp(open, ready() ? 1 : 0, 2.2, dt);
      for (const { door, side } of doors) door.rotation.y = side * open * 2.35;
      const cheering = all.some((tile) => tile.cheer > 0);
      for (const tile of all) {
        calm(tile, dt);
        const { group } = tile;
        group.position.x = THREE.MathUtils.damp(group.position.x, tile.to.x, 10, dt);
        group.position.y = THREE.MathUtils.damp(group.position.y, tile.to.y, 10, dt);
        const way = Math.hypot(tile.to.x - group.position.x, tile.to.y - group.position.y);
        group.position.z = tile.to.z + Math.min(0.03, way * 0.3);
        group.rotation.z = Math.sin(now * 9 + tile.index) * 0.13 * Math.min(1, tile.cheer * 2) + Math.sin(now * 26) * 0.09 * tile.refuse;
      }
      if (cheering && !all.some((tile) => tile.cheer > 0)) settle();
      if (flip > 0) {
        const before = flip;
        flip = Math.max(0, flip - dt * 2.2);
        // Turned over, and somebody else is on the other side.
        if (before > 0.5 && flip <= 0.5) drawSheet();
        sheet.scale.x = Math.max(0.02, Math.abs(flip * 2 - 1));
      } else sheet.scale.x = 1;
      sheet.rotation.z = -0.02 + (state?.fellows.solved ? Math.sin(now * 5) * 0.03 : 0);
      sneeze.forEach((s, k) => {
        const t = (now - puffed) / 1.2;
        s.visible = puffed >= 0 && t > 0 && t < 1;
        if (!s.visible) return;
        const a = (k / 12) * Math.PI * 2;
        s.position.copy(CABINET).add(vec(Math.cos(a) * 0.25 * t, Math.sin(a) * 0.2 * t, -0.05 - 0.2 * t));
        s.scale.setScalar(0.06 + t * 0.2);
        s.material.opacity = 0.18 * (1 - t);
      });
    },
  };
}
