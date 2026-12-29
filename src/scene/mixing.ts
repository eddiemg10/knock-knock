import * as THREE from 'three';
import type { GameState, Intent, MixingPuzzle, Role, Stain } from '../core/types';
import type { CabinAudio } from './audio';
import { paper } from './ink';
import { flat } from './level';
import { box, frame, lit, oakFrom, planed, rod, rounded, shadow, texture, warm, type AddTarget, type Facing, type Reads, type Spot } from './opening';

/**
 * Puzzle 5 in 3D: seven stained pages on a string in the kitchen, and the
 * photos of granny's apron in the living room. The kitchen picks a page up and
 * clicks the place it should go; the mixing bowl underneath tries the order.
 */
interface Deps {
  role: Role;
  puzzle: MixingPuzzle;
  scene: THREE.Scene;
  room: THREE.Object3D;
  audio: CabinAudio;
  puff: THREE.Texture;
  addTarget: AddTarget;
  addSpot(at: THREE.Vector3, w: number, h: number, facing: Facing, rise?: number): Spot;
  onIntent(intent: Intent): void;
  reads: Reads;
}
type C = CanvasRenderingContext2D;
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const INK = '#3a2c22';
const N = 7;

/** The same numbers every time, so a stain is the same stain wherever it is drawn. */
const noise = (seed: number) => {
  let s = seed * 9301 + 49297;
  return () => (s = (s * 9301 + 49297) % 233280) / 233280;
};

/** An uneven blot, centred on 0. */
function blot(c: C, r: number, seed: number, rough: number) {
  c.beginPath();
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const d = r * (1 + rough * (0.5 * Math.sin(a * 3 + seed) + 0.32 * Math.sin(a * 5 + seed * 2.1) + 0.18 * Math.sin(a * 9 + seed * 3.7)));
    c.lineTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  c.closePath();
}
const dots = (n: number, r: number, seed: number, draw: (x: number, y: number, k: number) => void) => {
  const random = noise(seed);
  for (let i = 0; i < n; i++) {
    const a = random() * Math.PI * 2;
    const d = Math.sqrt(random()) * r;
    draw(Math.cos(a) * d, Math.sin(a) * d, random());
  }
};
const dot = (c: C, x: number, y: number, r: number, colour: string) => {
  c.fillStyle = colour;
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.fill();
};

/** Colour and texture both say what it is. Solid, so what lies under it is clearly under it. */
const STAIN: Record<Stain | 'carrot', (c: C, r: number, seed: number) => void> = {
  egg(c, r, seed) {
    blot(c, r, seed, 0.1);
    c.fillStyle = '#e8b21e';
    c.fill();
    c.lineWidth = r * 0.07;
    c.strokeStyle = '#b07d0c';
    c.stroke();
    // A wet shine.
    c.strokeStyle = 'rgba(255,248,210,.9)';
    c.lineWidth = r * 0.12;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(0, 0, r * 0.62, Math.PI * 1.1, Math.PI * 1.5);
    c.stroke();
  },
  cocoa(c, r, seed) {
    blot(c, r * 0.9, seed, 0.12);
    c.fillStyle = '#5d3417';
    c.fill();
    dots(240, r * 1.16, seed, (x, y, k) => dot(c, x, y, r * (0.015 + k * 0.03), k > 0.5 ? '#3f210d' : '#7c4a24'));
  },
  raspberry(c, r, seed) {
    blot(c, r, seed, 0.24);
    c.fillStyle = '#b3203a';
    c.fill();
    c.lineWidth = r * 0.06;
    c.strokeStyle = '#7d1024';
    c.stroke();
    dots(20, r * 0.72, seed, (x, y, k) => {
      c.fillStyle = '#f0c9a0';
      c.beginPath();
      c.ellipse(x, y, r * 0.065, r * 0.035, k * 6, 0, 7);
      c.fill();
    });
  },
  pistachio(c, r, seed) {
    blot(c, r * 0.94, seed, 0.1);
    c.fillStyle = '#7f9c3a';
    c.fill();
    // Chopped: little angular pieces.
    dots(34, r, seed, (x, y, k) => {
      c.save();
      c.translate(x, y);
      c.rotate(k * 6);
      c.fillStyle = k > 0.5 ? '#a9c25a' : '#55702a';
      c.beginPath();
      c.moveTo(-r * 0.11, r * 0.07);
      c.lineTo(r * 0.02, -r * 0.11);
      c.lineTo(r * 0.12, r * 0.05);
      c.fill();
      c.restore();
    });
  },
  blueberry(c, r, seed) {
    blot(c, r, seed, 0.18);
    c.fillStyle = '#34457f';
    c.fill();
    // Dried in rings.
    for (const k of [0.95, 0.7, 0.44]) {
      c.save();
      c.scale(k, k);
      blot(c, r, seed, 0.18);
      c.lineWidth = r * 0.075;
      c.strokeStyle = k === 0.7 ? '#6c7fc0' : '#1e2a57';
      c.stroke();
      c.restore();
    }
  },
  cream(c, r, seed) {
    blot(c, r * 0.95, seed, 0.13);
    c.fillStyle = '#fffdf6';
    c.fill();
    c.lineWidth = r * 0.07;
    c.strokeStyle = '#a99c84';
    c.stroke();
    // Whipped: one soft swirl.
    c.lineWidth = r * 0.06;
    c.beginPath();
    for (let i = 0; i <= 50; i++) c.lineTo(Math.cos(i * 0.26) * r * 0.012 * i, Math.sin(i * 0.26) * r * 0.012 * i);
    c.stroke();
  },
  poppy(c, r, seed) {
    blot(c, r * 0.9, seed, 0.08);
    c.fillStyle = '#8f8b88';
    c.fill();
    dots(110, r * 1.08, seed, (x, y, k) => dot(c, x, y, r * (0.045 + k * 0.025), '#16151a'));
  },
  carrot(c, r, seed) {
    blot(c, r * 0.9, seed, 0.12);
    c.fillStyle = '#e07b22';
    c.fill();
    // Grated.
    dots(26, r * 0.95, seed, (x, y, k) => {
      c.strokeStyle = k > 0.5 ? '#f7a552' : '#b4560d';
      c.lineWidth = r * 0.07;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + Math.cos(k * 20) * r * 0.26, y + Math.sin(k * 20) * r * 0.26);
      c.stroke();
    });
  },
};
export function stain(c: C, which: Stain | 'carrot', x: number, y: number, r: number, seed = 1) {
  c.save();
  c.translate(x, y);
  STAIN[which](c, r, seed);
  c.restore();
}

const path = (c: C, d: string, fill: string | null, line = true) => {
  const p = new Path2D(d);
  if (fill) {
    c.fillStyle = fill;
    c.fill(p);
  }
  if (line) c.stroke(p);
};
/** The ingredient itself, in a box of 100, standing on 95. */
const THING: Record<Stain, (c: C) => void> = {
  egg(c) {
    path(c, 'M34 90 Q12 88 14 62 Q18 36 36 34 Q54 36 57 62 Q58 88 34 90Z', '#ead2ae');
    path(c, 'M56 88 L52 70 L60 76 L66 66 L74 75 L82 66 L90 74 Q92 92 72 93 Q60 94 56 88Z', '#f4e6cb');
    path(c, 'M60 74 Q72 58 86 72 L82 67 L74 75 L66 66Z', '#e8b21e');
  },
  cocoa(c) {
    path(c, 'M22 36 L78 36 L78 92 Q50 98 22 92Z', '#7c4a24');
    path(c, 'M18 24 L82 24 L82 38 L18 38Z', '#a9764a');
    path(c, 'M34 56 Q50 46 66 56 Q66 74 50 80 Q34 74 34 56Z', '#5d3417');
    path(c, 'M50 52 L50 78 M42 54 Q40 66 46 77 M58 54 Q60 66 54 77', null);
  },
  raspberry(c) {
    for (const [x, y] of [[32, 48], [50, 46], [68, 48], [38, 62], [55, 61], [66, 64], [44, 76], [58, 76], [51, 87]] as const) {
      c.beginPath();
      c.arc(x, y, 10.5, 0, 7);
      c.fillStyle = '#c22c48';
      c.fill();
      c.stroke();
    }
    path(c, 'M50 40 L30 30 L44 28 L50 12 L57 28 L72 30Z', '#5e7c36');
  },
  pistachio(c) {
    for (const [x, y, a] of [[32, 66, -0.5], [68, 68, 0.6], [50, 40, 0.1]] as const) {
      c.save();
      c.translate(x, y);
      c.rotate(a);
      path(c, 'M0 -26 Q20 -14 17 8 Q12 26 0 26 Q-14 26 -17 6 Q-18 -14 0 -26Z', '#e2cda2');
      path(c, 'M0 -24 Q9 -8 6 10 Q3 20 0 22 Q-5 16 -6 6 Q-6 -10 0 -24Z', '#8fae44');
      c.restore();
    }
  },
  blueberry(c) {
    for (const [x, y] of [[32, 66], [66, 70], [50, 42]] as const) {
      c.beginPath();
      c.arc(x, y, 20, 0, 7);
      c.fillStyle = '#45589a';
      c.fill();
      c.stroke();
      c.beginPath();
      c.arc(x + 2, y - 7, 6.5, 0, 7);
      c.fillStyle = '#1e2a57';
      c.fill();
      c.stroke();
    }
  },
  cream(c) {
    path(c, 'M26 34 L70 34 Q66 52 74 66 Q80 94 48 94 Q16 94 22 66 Q30 52 26 34Z', '#f1ebdf');
    path(c, 'M70 40 Q92 40 88 60 Q86 74 75 72', null);
    path(c, 'M26 34 Q18 28 20 22 Q46 30 70 34Z', '#fffdf6');
    path(c, 'M23 62 Q48 70 73 62', null);
  },
  poppy(c) {
    path(c, 'M50 62 Q48 80 54 95', null);
    path(c, 'M50 62 Q28 60 28 40 Q30 22 50 22 Q70 22 72 40 Q72 60 50 62Z', '#a9a37c');
    path(c, 'M30 22 L38 12 L45 18 L50 10 L56 18 L63 12 L70 22 Q50 28 30 22Z', '#8b8560');
    path(c, 'M40 26 Q36 42 42 58 M60 26 Q64 42 58 58 M50 26 L50 60', null);
    for (const [x, y] of [[74, 74], [82, 82], [70, 86], [78, 92], [88, 92], [66, 94]] as const) dot(c, x, y, 3, '#16151a');
  },
};

/** One loose page: what goes in, and under it what granny's fingers left behind. */
const pageMap = (page: Stain, under: readonly Stain[]) =>
  texture(384, 540, (c) => {
    paper(c, 384, 540, '#f0e4c8', 0.3);
    c.save();
    c.translate(104, 62);
    c.scale(1.76, 1.76);
    c.lineWidth = 2.6;
    c.lineJoin = c.lineCap = 'round';
    c.strokeStyle = INK;
    THING[page](c);
    c.restore();
    const seed = page.length * 7 + page.charCodeAt(0);
    under.forEach((which, i) => {
      const a = (seed % 6) + (i * Math.PI * 2) / Math.max(2, under.length);
      stain(c, which, 192 + Math.cos(a) * 88, 402 + Math.sin(a) * 62, 62, seed + i);
    });
    stain(c, page, 192, 402, 78, seed);
  });

/** Where each stain fell on the apron that day. Stains stay where they are from photo to photo. */
const FELL: Record<Stain, readonly [number, number]> = {
  egg: [222, 408], cocoa: [304, 406], raspberry: [264, 488], pistachio: [334, 500], blueberry: [190, 520], cream: [248, 592], poppy: [340, 594],
};
/** The other day: other places. */
const ELSEWHERE: readonly (readonly [number, number])[] = [[232, 442], [312, 430], [204, 562], [318, 556]];

const photoMap = ({ stains, carrot }: MixingPuzzle['photos'][number], n: number) =>
  texture(520, 700, (c) => {
    c.fillStyle = '#f4ecd9';
    c.fillRect(0, 0, 520, 700);
    c.save();
    c.beginPath();
    c.rect(28, 28, 464, 644);
    c.clip();
    const wall = c.createLinearGradient(0, 0, 0, 700);
    wall.addColorStop(0, '#b9a88a');
    wall.addColorStop(1, '#8b7657');
    c.fillStyle = wall;
    c.fillRect(0, 0, 520, 700);
    // The kitchen behind her: tiles and a shelf.
    c.strokeStyle = 'rgba(70,50,30,.18)';
    c.lineWidth = 2;
    for (let i = 0; i < 12; i++) {
      c.strokeRect(-10 + i * 52, 170, 52, 52);
      c.strokeRect(-10 + i * 52, 222, 52, 52);
    }
    c.fillStyle = '#6b4a30';
    c.fillRect(0, 150, 520, 12);
    c.strokeStyle = INK;
    c.lineWidth = 5;
    c.lineJoin = c.lineCap = 'round';
    const tilt = [-0.03, 0.02, 0.045][n]!;
    c.translate(260, 700);
    c.rotate(tilt);
    c.translate(-260, -700);
    // Dress, arms, apron, head.
    path(c, 'M150 330 Q170 262 260 262 Q350 262 372 330 L424 720 L98 720Z', '#5c6b6d');
    if (n === 0) path(c, 'M158 312 Q92 372 76 470 L118 486 Q136 420 172 392 M364 312 Q440 350 452 262 L414 246 Q404 296 356 290', '#5c6b6d');
    else if (n === 1) path(c, 'M158 312 Q70 392 116 470 L152 446 Q134 412 176 384 M364 312 Q452 392 406 470 L370 446 Q388 412 346 384', '#5c6b6d');
    else path(c, 'M158 312 Q60 330 58 236 L98 226 Q104 286 172 286 M364 312 Q432 372 446 470 L406 486 Q386 420 350 392', '#5c6b6d');
    path(c, 'M206 270 L200 356 Q150 372 124 700 L402 700 Q372 372 324 356 L316 270 Q262 300 206 270Z', '#ded0b0');
    path(c, 'M202 356 Q262 372 324 356', null);
    path(c, 'M222 232 L222 268 Q260 292 298 268 L298 232Z', '#d8ae8a');
    c.beginPath();
    c.ellipse(260, 178, 62, 70, 0, 0, 7);
    c.fillStyle = '#e2bb98';
    c.fill();
    c.stroke();
    path(c, 'M194 176 Q190 98 260 94 Q330 98 326 176 Q312 128 260 132 Q208 128 194 176Z', '#e9e6e0');
    c.beginPath();
    c.arc(260, 78, 30, 0, 7);
    c.fillStyle = '#e9e6e0';
    c.fill();
    c.stroke();
    // Laughing, eyes shut.
    path(c, 'M222 178 q12 -12 24 0 M274 178 q12 -12 24 0', null);
    path(c, 'M232 206 Q260 238 288 206 Q260 214 232 206Z', '#8f3b32');
    [...stains].forEach((which, i) => stain(c, which, ...(carrot ? ELSEWHERE[i]! : FELL[which]), 40, which.length * 5 + i));
    if (carrot) stain(c, 'carrot', ...ELSEWHERE[3]!, 46, 4);
    c.restore();
    c.fillStyle = 'rgba(150,100,40,.1)';
    c.fillRect(28, 28, 464, 644);
  });

/** The string, end to end, in front of the wall. Left is left for someone looking at it. */
const LINE = { x: 1.48, y: 1.83, z: 1.965, half: 0.66 };
const PAGE_W = 0.15;
const PAGE_H = 0.211;
const slotAt = (i: number) => {
  const x = ((i + 0.5) / N - 0.5) * 2 * (LINE.half - 0.03);
  return vec(x, -0.055 * (1 - (x / LINE.half) ** 2), 0.012);
};

export function createMixing({ role, puzzle, scene, room, audio, puff, addTarget, addSpot, onIntent, reads }: Deps) {
  const live = (hit: THREE.Object3D, on: boolean) => hit.layers.set(on ? 0 : 1);
  let state: GameState | null = null;

  if (role === 'living') {
    const oak = oakFrom(room);
    puzzle.photos.forEach((photo, i) => {
      const map = photoMap(photo, i);
      const at = vec(-0.05 - i * 0.25, 1.86 + (i % 2) * 0.03, 2.496);
      const group = new THREE.Group();
      group.position.copy(at);
      group.rotation.set(0, Math.PI, [0.025, -0.02, 0.03][i]!);
      const cast = shadow(0.19, 0.25, 0.014, 0.5);
      cast.position.set(0.004, -0.01, 0.0006);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.156, 0.21), lit(map, 0.14));
      face.position.z = 0.006;
      group.add(cast, new THREE.Mesh(frame(0.186, 0.24, 0.016, 0.012, 0.004), oak), face);
      scene.add(group);
      addTarget(at, [0.19, 0.245, 0.05], 'Look at the photo', reads(`mixing${i}`, map));
      addSpot(at, 0.24, 0.29, 'north');
    });
    return { apply() {}, update() {} };
  }

  // --- kitchen ---
  const wall = new THREE.Group();
  wall.position.set(LINE.x, LINE.y, LINE.z);
  wall.rotation.y = Math.PI;
  scene.add(wall);
  wall.updateMatrixWorld(true);
  const brass = warm(0xb08d57, 0.08, 0.32, 0.85);
  const peg = warm(0xc79c66, 0.1, 0.8);
  const points = Array.from({ length: 13 }, (_, i) => {
    const x = (i / 6 - 1) * LINE.half;
    return vec(x, -0.055 * (1 - (x / LINE.half) ** 2), 0);
  });
  wall.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 48, 0.0024, 6), warm(0x8a7350, 0.06, 0.95)));
  for (const x of [-LINE.half, LINE.half]) {
    const nail = rod(0.006, 0.006, 0.03, brass, x, 0, -0.02);
    nail.rotation.x = Math.PI / 2;
    wall.add(nail);
  }
  for (let i = 0; i < N; i++) {
    const g = new THREE.Group();
    g.position.copy(slotAt(i)).setZ(0);
    g.rotation.z = Math.sin(i * 2.3) * 0.1;
    g.add(rounded(0.011, 0.062, 0.008, 0.002, peg, 0, -0.012, -0.006), rounded(0.011, 0.062, 0.008, 0.002, peg, 0, -0.012, 0.02), box(0.014, 0.004, 0.03, brass, 0, -0.004, 0.007));
    const cast = shadow(0.012, 0.06, 0.01, 0.4);
    cast.position.set(0.004, -0.03, -0.034);
    g.add(cast);
    wall.add(g);
  }

  const edge = warm(0xd9c8a4, 0.05, 0.9);
  const pages = new Map<Stain, { group: THREE.Group; to: THREE.Vector3; sway: number }>();
  puzzle.order.forEach((page) => {
    const group = new THREE.Group();
    const sheet = box(PAGE_W, PAGE_H, 0.001, [edge, edge, edge, edge, lit(pageMap(page, puzzle.under[page]), 0.1), edge], 0, -PAGE_H / 2 + 0.012, 0);
    const cast = shadow(PAGE_W, PAGE_H, 0.016, 0.45);
    cast.position.set(0.006, -PAGE_H / 2, -0.03);
    group.add(cast, sheet);
    group.visible = false;
    wall.add(group);
    pages.set(page, { group, to: vec(0, 0, 0), sway: 0 });
  });

  /** The page that is off the string, waiting for a place. */
  let picked: Stain | null = null;
  const slots = Array.from({ length: N }, (_, i) => {
    const at = wall.localToWorld(slotAt(i).add(vec(0, -PAGE_H / 2, 0.01)));
    addSpot(at, PAGE_W * 1.35, PAGE_H * 1.25, 'north');
    return addTarget(at, [PAGE_W + 0.018, PAGE_H + 0.02, 0.05], () => (picked ? 'Hang it here' : 'Take this page'), () => {
      const here = state?.mixing.string[i];
      if (!here) return;
      if (!picked) {
        picked = here;
        audio.play('paper_pick', { position: at });
      } else {
        audio.play('paper_put', { position: at });
        if (picked !== here) onIntent({ type: 'pages/move', page: picked, to: i });
        picked = null;
      }
      settle();
    });
  });

  // A shelf under the string, with the bowl everything ends up in.
  const oak = oakFrom(room);
  const shelf = new THREE.Group();
  shelf.position.set(LINE.x, 1.27, 1.88);
  shelf.rotation.y = Math.PI;
  shelf.add(planed(rounded(0.46, 0.024, 0.22, 0.004, oak)));
  for (const x of [-0.17, 0.17]) shelf.add(box(0.012, 0.09, 0.012, brass, x, -0.055, -0.095), box(0.012, 0.012, 0.15, brass, x, -0.018, -0.03));
  const under = shadow(0.44, 0.1, 0.03, 0.4);
  under.position.set(0.01, -0.07, -0.108);
  shelf.add(under);
  const bowl = new THREE.Group();
  bowl.position.y = 0.012;
  const china = warm(0xe9e2d2, 0.04, 0.3);
  const curve = ([[0, 0], [0.04, 0], [0.042, 0.008], [0.07, 0.03], [0.09, 0.065], [0.098, 0.1], [0.102, 0.102], [0.098, 0.105], [0.09, 0.098], [0.08, 0.06], [0.055, 0.025], [0, 0.014]] as const).map(([x, y]) => new THREE.Vector2(x, y));
  bowl.add(new THREE.Mesh(new THREE.LatheGeometry(curve, 56), china));
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.0935, 0.0028, 8, 56), warm(0x2f4238, 0.1, 0.4));
  bowl.add(flat(band, 0, 0.078, 0));
  const spoon = new THREE.Group();
  spoon.add(rod(0.0045, 0.006, 0.23, peg, 0, 0.115, 0));
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.02, 20, 14), peg);
  head.scale.set(1, 1.4, 0.4);
  spoon.add(head);
  spoon.position.set(0.01, 0.03, 0);
  spoon.rotation.z = -0.5;
  bowl.add(spoon, flat(shadow(0.1, 0.1, 0.02, 0.6), 0, 0.001, 0));
  shelf.add(bowl);
  scene.add(shelf);
  const bowlAt = vec(LINE.x, 1.35, 1.88);
  const bowlHit = addTarget(bowlAt, [0.24, 0.2, 0.22], 'Mix it in this order', () => onIntent({ type: 'pages/try' }));

  // --- flour ---
  const flour = Array.from({ length: 22 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, opacity: 0, color: 0xf2ebdc }));
    s.visible = false;
    scene.add(s);
    return s;
  });
  let sneezed = -1;
  let shake = 0;
  let stir = 0;
  let clock = 0;

  const settle = () => {
    if (!state) return;
    const { mixing, cups } = state;
    mixing.string.forEach((page, i) => {
      const it = pages.get(page)!;
      it.to.copy(slotAt(i));
      if (picked === page) it.to.add(vec(0, 0.045, 0.05));
      it.group.visible = cups.solved;
    });
    for (const hit of slots) live(hit, cups.solved && !mixing.solved);
    live(bowlHit, cups.solved && !mixing.solved);
  };

  return {
    view: () => ({ leaf: picked }),
    setView(v: Record<string, unknown>) {
      picked = state?.mixing.string.find((page) => page === v.leaf) ?? null;
      settle();
    },
    apply(next: GameState, initial: boolean) {
      const last = initial ? null : state;
      state = next;
      if (next.mixing.solved || !next.cups.solved) picked = null;
      settle();
      if (!last || (!last.cups.solved && next.cups.solved)) for (const it of pages.values()) it.group.position.copy(it.to).add(vec(0, last ? 0.12 : 0, 0));
      if (last && next.mixing.tries > last.mixing.tries) {
        stir = 1;
        if (next.mixing.solved) audio.play('solved', { position: bowlAt });
        else {
          sneezed = clock;
          shake = 1;
          audio.play('paper_put', { position: bowlAt, gain: 1.4, rate: 0.6 });
        }
      }
    },
    update(dt: number, now: number) {
      clock = now;
      shake = Math.max(0, shake - dt * 1.1);
      stir = Math.max(0, stir - dt * (state?.mixing.solved ? 0.35 : 1.2));
      let i = 0;
      for (const it of pages.values()) {
        i++;
        const { position } = it.group;
        const before = position.x;
        position.x = THREE.MathUtils.damp(position.x, it.to.x, 8, dt);
        position.y = THREE.MathUtils.damp(position.y, it.to.y, 8, dt);
        // Swing out over the others while on the way.
        position.z = THREE.MathUtils.damp(position.z, it.to.z + Math.min(0.05, Math.abs(it.to.x - position.x) * 0.4), 8, dt);
        const speed = dt > 0 ? (position.x - before) / dt : 0;
        it.sway = THREE.MathUtils.damp(it.sway, THREE.MathUtils.clamp(speed * 0.25, -0.3, 0.3), 6, dt);
        it.group.rotation.z = it.sway + Math.sin(now * 1.1 + i * 1.7) * 0.008 + shake * Math.sin(now * 42 + i) * 0.07;
      }
      spoon.rotation.set(Math.sin(now * 9) * 0.35 * stir, 0, -0.5 + Math.cos(now * 9) * 0.3 * stir);
      flour.forEach((s, k) => {
        const t = (now - sneezed - (k % 7) * 0.03) / 1.7;
        s.visible = sneezed >= 0 && t > 0 && t < 1;
        if (!s.visible) return;
        const a = (k / flour.length - 0.5) * 2;
        const out = 1 - (1 - t) ** 3;
        s.position.set(LINE.x + a * (0.25 + out * 0.5), 1.42 + ((k * 7) % 11) * 0.03 + out * 0.12 - t * t * 0.25, 1.86 - out * (0.15 + ((k * 5) % 9) * 0.05));
        s.scale.setScalar(0.08 + out * 0.32);
        s.material.opacity = 0.15 * (1 - t);
      });
    },
  };
}
