import * as THREE from 'three';
import type { Fellow, FellowsPuzzle, GameState, Intent, Role } from '../core/types';
import { MISSING } from '../puzzles/fellows';
import type { CabinAudio } from './audio';
import { paper } from './ink';
import { flat } from './level';
import type { LampLight } from './materials';
import { box, lit, oakFrom, planed, rounded, shadow, texture, warm, type AddTarget, type Facing, type Spot } from './opening';

/**
 * Puzzle 6 in 3D: granny's little fellows. The kitchen has all twelve on a rack
 * of spice jars. The living room has a framed picture of their party, with two
 * empty chairs. Nothing here appears or changes by itself: it is all in place
 * from the first minute, and only answers once the batter is ready.
 */
interface Deps {
  role: Role;
  puzzle: FellowsPuzzle;
  scene: THREE.Scene;
  room: THREE.Object3D;
  audio: CabinAudio;
  lamplight: LampLight;
  puff: THREE.Texture;
  addTarget: AddTarget;
  addSpot(at: THREE.Vector3, w: number, h: number, facing: Facing, rise?: number): Spot;
  onIntent(intent: Intent): void;
  reads(name: string, map: THREE.Texture): () => void;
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
  return deps.role === 'kitchen' ? jars(deps) : party(deps);
}

/** The west wall, south of the window. Left is left for someone looking at it. */
const RACK = vec(-2.335, 1.5, 1.14);
const JAR_R = 0.044;
const PER_SHELF = 4;
/** The mixing bowl on the worktop, where the pinch goes. */
const BOWL = vec(1.345, 1.0, -1.6);

function jars({ puzzle, scene, room, lamplight, audio, puff, addTarget, addSpot, onIntent, say }: Deps) {
  const oak = oakFrom(room);
  const brass = warm(0xa07a45, 0.008, 0.36, 0.85);
  const china = warm(0xd9d2c0, 0.012, 0.35);
  const rack = new THREE.Group();
  rack.position.copy(RACK);
  rack.rotation.y = Math.PI / 2;
  scene.add(rack);
  rack.updateMatrixWorld(true);
  const W = 0.72;
  const SHELVES = [0.2, -0.04, -0.28];
  for (const y of SHELVES) rack.add(planed(rounded(W, 0.018, 0.12, 0.003, oak, 0, y, 0)), box(W - 0.03, 0.005, 0.005, brass, 0, y + 0.02, 0.057));
  for (const x of [-W / 2, W / 2]) rack.add(planed(rounded(0.018, 0.72, 0.125, 0.003, oak, x, 0.03, 0)));
  rack.add(planed(rounded(W + 0.018, 0.018, 0.125, 0.003, oak, 0, 0.385, 0)));
  const back = shadow(W, 0.72, 0.03, 0.5);
  back.position.set(0.01, 0.02, -0.0615);
  rack.add(back);

  let state: GameState | null = null;
  type Jar = Alive & { group: THREE.Group; lid: THREE.Group; hit: THREE.Object3D; home: THREE.Vector3; out: number };
  const profile = ([[0, 0], [0.04, 0], [JAR_R, 0.005], [JAR_R, 0.105], [0.038, 0.116], [0.034, 0.12], [0.034, 0.126]] as const).map(([x, y]) => new THREE.Vector2(x, y));
  const shape = new THREE.LatheGeometry(profile, 40);
  const label = new THREE.CylinderGeometry(JAR_R + 0.0006, JAR_R + 0.0006, 0.092, 24, 1, true, -1.08, 2.16);
  const cork = warm(0x9a7348, 0.01, 0.9);
  const all: Jar[] = puzzle.jars.map((fellow, index) => {
    const home = vec(((index % PER_SHELF) - (PER_SHELF - 1) / 2) * 0.168, SHELVES[Math.floor(index / PER_SHELF)]! + 0.009, 0.002);
    const group = new THREE.Group();
    group.position.copy(home);
    const lid = new THREE.Group();
    lid.position.y = 0.124;
    const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.033, 0.02, 32), cork);
    plug.position.y = 0.008;
    lid.add(plug);
    group.add(new THREE.Mesh(shape, china), new THREE.Mesh(label, lit(portrait(fellow, 384, 384, 0.3), 0.015)).translateY(0.056), lid, flat(shadow(0.07, 0.07, 0.014, 0.6), 0, 0.001, 0));
    rack.add(group);
    const at = rack.localToWorld(home.clone().add(vec(0, 0.07, 0.01)));
    const hit = addTarget(at, [0.11, 0.15, 0.14], () => (state?.fellows.picked.includes(index) ? 'Put it back' : 'Take this one'), () => onIntent({ type: 'jar/pick', index }));
    hit.layers.set(1);
    addSpot(at, 0.17, 0.17, 'east');
    return { group, lid, hit, home, out: 0, cheer: 0, refuse: 0 };
  });
  lamplight(rack);
  // Close enough to see a whole shelf at once.
  for (const y of SHELVES) addSpot(rack.localToWorld(vec(0, y + 0.075, 0.05)), W * 0.95, 0.2, 'east');

  const bowlHit = addTarget(BOWL, [0.26, 0.2, 0.26], 'Add a pinch of both', () => {
    if ((state?.fellows.picked.length ?? 0) < MISSING) say('A pinch of what?');
    else onIntent({ type: 'jar/pinch' });
  });
  bowlHit.layers.set(1);

  const dust = Array.from({ length: 26 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, opacity: 0, color: 0xf4efe4 }));
    s.visible = false;
    scene.add(s);
    return s;
  });
  let burst = { since: -10, sneeze: false };
  let clock = 0;

  return {
    apply(next: GameState, initial: boolean) {
      const last = initial ? null : state;
      state = next;
      const { fellows, mixing } = next;
      const on = mixing.solved && !fellows.solved;
      for (const jar of all) jar.hit.layers.set(on ? 0 : 1);
      bowlHit.layers.set(on ? 0 : 1);
      if (!last) {
        all.forEach((jar, i) => (jar.out = fellows.picked.includes(i) && !fellows.solved ? 1 : 0));
        return;
      }
      if (fellows.tries > last.fellows.tries) {
        burst = { since: clock, sneeze: !fellows.solved };
        for (const i of last.fellows.picked) all[i]![fellows.solved ? 'cheer' : 'refuse'] = 1;
        if (fellows.solved) for (const jar of all) jar.cheer = 1;
        audio.play(fellows.solved ? 'solved' : 'paper_put', { position: BOWL, rate: fellows.solved ? 1 : 0.55, gain: 1.2 });
        if (fellows.solved) window.setTimeout(() => say('Salt and nutmeg!'), 900);
      } else if (fellows.picked.length !== last.fellows.picked.length || fellows.picked.some((n, i) => n !== last.fellows.picked[i])) audio.play('paper_pick', { position: RACK, rate: 0.8 });
    },
    update(dt: number, now: number) {
      clock = now;
      all.forEach((jar, i) => {
        calm(jar, dt);
        jar.out = THREE.MathUtils.damp(jar.out, state?.fellows.picked.includes(i) && !state.fellows.solved ? 1 : 0, 7, dt);
        const { group, lid } = jar;
        const cheer = Math.min(1, jar.cheer * 2);
        group.rotation.z = Math.sin(now * 9 + i) * 0.11 * cheer;
        group.position.copy(jar.home);
        // Taken down: forward to the edge, with the cork off. Easy to see from across the room.
        group.position.z += jar.out * 0.075;
        group.position.y += jar.out * 0.012 + Math.abs(Math.sin(now * 7 + i * 0.8)) * 0.02 * cheer;
        group.position.x += Math.sin(now * 26) * 0.007 * jar.refuse;
        lid.position.set(jar.out * 0.05, 0.124 + jar.out * 0.012, 0);
        lid.rotation.z = -jar.out * 0.55;
      });
      dust.forEach((s, k) => {
        const t = (now - burst.since - (k % 9) * (burst.sneeze ? 0.02 : 0.1)) / 1.4;
        s.visible = t > 0 && t < 1;
        if (!s.visible) return;
        const a = k * 2.4;
        const out = 1 - (1 - t) ** 2;
        if (burst.sneeze) s.position.copy(BOWL).add(vec(Math.cos(a) * out * 0.24, 0.05 + out * 0.2, Math.sin(a) * out * 0.2));
        else s.position.copy(BOWL).add(vec(Math.cos(a) * 0.035, 0.3 - 0.3 * t, Math.sin(a) * 0.035));
        s.scale.setScalar(burst.sneeze ? 0.06 + out * 0.2 : 0.014);
        s.material.opacity = (burst.sneeze ? 0.22 : 0.95) * (1 - t);
      });
    },
  };
}

/** The south wall, in the corner by the window. */
const PICTURE = vec(-2.16, 1.52, 2.49);

function party({ lamplight, puzzle, scene, room, audio, addTarget, addSpot, reads }: Deps) {
  const oak = oakFrom(room);
  const W = 0.78;
  const H = 0.5;
  const TW = 1560;
  const TH = 1000;
  const map = texture(TW, TH, (c) => {
    paper(c, TW, TH, '#f1e6ca', 0.25);
    c.lineJoin = c.lineCap = 'round';
    const row = TH / 2;
    const place = TW / 6;
    // Bunting along the top.
    c.strokeStyle = INK;
    c.lineWidth = 4;
    line(c, `M20 16 Q${TW / 2} 74 ${TW - 20} 16`);
    for (let i = 1; i < 14; i++) {
      const x = (i / 14) * TW;
      const y = 16 + 58 * 2 * (i / 14) * (1 - i / 14);
      line(c, `M${x - 20} ${y} L${x + 20} ${y} L${x} ${y + 32}Z`, ['#b98a5e', '#6f8f86', '#c0673f'][i % 3]!);
    }
    for (const r of [0, 1]) {
      const table = r * row + row * 0.79;
      puzzle.seats.slice(r * 6, r * 6 + 6).forEach((jar, i) => {
        const x = place * (i + 0.5);
        // A chair behind everyone, so an empty one reads as an empty place.
        c.strokeStyle = '#7b5a3a';
        c.lineWidth = 9;
        const top = table - 210;
        if (jar === null) {
          line(c, `M${x - 62} ${table + 20} L${x - 62} ${top + 46} Q${x} ${top - 10} ${x + 62} ${top + 46} L${x + 62} ${table + 20}`);
          line(c, `M${x - 62} ${top + 92} L${x + 62} ${top + 92} M${x - 24} ${top + 26} L${x - 24} ${top + 92} M${x + 24} ${top + 26} L${x + 24} ${top + 92}`);
        } else drawFellow(c, puzzle.jars[jar]!, x, table - 96, 286);
      });
      // The cloth hides their feet.
      c.strokeStyle = INK;
      c.lineWidth = 4;
      line(c, `M10 ${table} L${TW - 10} ${table} L${TW - 10} ${table + 74} ${Array.from({ length: 13 }, (_, i) => `Q${TW - 10 - (i + 0.5) * (TW - 20) / 13} ${table + 100} ${TW - 10 - (i + 1) * (TW - 20) / 13} ${table + 74}`).join(' ')}Z`, '#fbf7ec');
      for (let i = 0; i < 6; i++) round(c, place * (i + 0.5), table + 32, 52, 15, '#dfe5e2');
    }
  });
  const frame = new THREE.Group();
  frame.position.copy(PICTURE);
  frame.rotation.y = Math.PI;
  frame.add(new THREE.Mesh(new THREE.PlaneGeometry(W, H), lit(map, 0.015)).translateZ(0.012));
  const edge = 0.028;
  for (const y of [-1, 1]) frame.add(planed(rounded(W + edge * 2, edge, 0.024, 0.004, oak, 0, (y * (H + edge)) / 2, 0.012)));
  for (const x of [-1, 1]) frame.add(planed(rounded(edge, H, 0.024, 0.004, oak, (x * (W + edge)) / 2, 0, 0.012)));
  const cast = shadow(W + edge * 2, H + edge * 2, 0.025, 0.5);
  cast.position.set(0.01, -0.015, 0.001);
  frame.add(cast);
  lamplight(frame);
  scene.add(frame);
  addTarget(PICTURE.clone().setZ(PICTURE.z - 0.02), [W, H, 0.04], 'Look at the party', reads('The party', map));
  addSpot(PICTURE.clone().setZ(PICTURE.z - 0.02), W * 1.04, H * 1.06, 'north');

  let state: GameState | null = null;
  return {
    apply(next: GameState, initial: boolean) {
      if (!initial && state && next.fellows.solved && !state.fellows.solved) audio.play('solved', { position: PICTURE });
      state = next;
    },
    update() {},
  };
}
