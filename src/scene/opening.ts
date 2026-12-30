import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Intent, OpeningPuzzle, OpeningState, Picture, Role } from '../core/types';
import { OPENING_WRITING, canTalk } from '../puzzles/opening';
import type { CabinAudio } from './audio';

/**
 * The opening puzzle in 3D: the door to knock on, the drawing, the tin, the
 * things to count and the cover on the breaker panel. All of it is built here,
 * so the baked rooms do not change. Only the shapes and how many there are
 * belong to the puzzle; the rest is looks.
 */

/** A wall a thing hangs on is named by where the thing faces. Anything else, such as a table top, gives the direction to look from. */
export type Facing = 'south' | 'north' | 'west' | 'east' | THREE.Vector3;
export interface Spot {
  at: THREE.Vector3;
  w: number;
  h: number;
  normal: THREE.Vector3;
  /** How far above its middle the eye goes. */
  rise: number;
  box: THREE.Box3;
  /** The nearest the eye may come, in metres, when that is not the usual distance. */
  close?: number;
  /** Set while there is nothing to see. */
  off?: boolean;
}
/** Registers a drawn page under a name of its own, and gives back what opens it. */
/** `back` is what a click turns the page over to, if anything. */
export type Reads = (name: string, map: THREE.Texture, back?: () => THREE.Texture | null) => () => void;
export type AddTarget = (at: THREE.Vector3, size: [number, number, number], name: string | (() => string), press: () => void) => THREE.Object3D;
interface Deps {
  role: Role;
  /** This game's counts, tins and drawing. They never change once a game has started. */
  puzzle: OpeningPuzzle;
  scene: THREE.Scene;
  /** The baked room, to borrow its timber from. */
  room: THREE.Object3D;
  audio: CabinAudio;
  puff: THREE.Texture;
  addTarget: AddTarget;
  onIntent(intent: Intent): void;
  /** The walkie-talkie was tapped. */
  onToggleMute(): void;
  /** The player has the brass key in hand. */
  hasKey(): boolean;
  /** Something worth leaning in to: its middle, how wide and tall it is, and which way it faces. */
  addSpot(at: THREE.Vector3, w: number, h: number, facing: Facing, rise?: number): Spot;
}

const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Where things are. Both doors are on the east wall, which is x = wall. */
export const PLACE = {
  living: { wall: 3, door: 1.35, chart: vec(2.985, 1.665, 0.44), tin: vec(2.86, 1.07, 0.44), shelf: true },
  kitchen: { wall: 2.4, door: -0.3, chart: vec(2.39, 1.62, 0.47), tin: vec(2.17, 0.869, 0.86), shelf: false },
} as const;

/** Mixed up, never two alike in a row if it can be helped, and always the same way for the same counts. */
export function arrange(counts: Partial<Record<Picture, number>>): Picture[] {
  const left = (Object.entries(counts) as [Picture, number][]).map(([picture, n]) => ({ picture, n, all: n }));
  const order: Picture[] = [];
  for (let total = left.reduce((sum, l) => sum + l.n, 0); total > 0; total--) {
    const free = left.filter((l) => l.n > 0 && l.picture !== order.at(-1));
    const next = (free.length ? free : left.filter((l) => l.n > 0)).reduce((a, b) => (b.n / b.all > a.n / a.all || (b.n / b.all === a.n / a.all && b.n > a.n) ? b : a));
    next.n--;
    order.push(next.picture);
  }
  return order;
}

/** Where ornaments hang: from, to, how far the string sags, and how many it holds in comfort. */
const STRINGS: Record<Role, { from: THREE.Vector3; to: THREE.Vector3; sag: number; room: number; wall?: boolean }[]> = {
  living: [
    { from: vec(-1.36, 2.36, -2.07), to: vec(0.36, 2.36, -2.07), sag: 0.17, room: 7, wall: true },
    { from: vec(-2.79, 2.32, 0.98), to: vec(-2.79, 2.32, -0.88), sag: 0.15, room: 5 },
  ],
  kitchen: [
    { from: vec(-1.92, 1.505, -1.785), to: vec(-0.72, 1.505, -1.785), sag: 0, room: 6 },
    { from: vec(-2.3, 2.16, -0.12), to: vec(-2.3, 2.16, -1.36), sag: 0.12, room: 5 },
  ],
};

// --- pictures: one outline each, used for the ornament, the drawing and the tin ----------------
const outlines = new Map<Picture, THREE.Shape>();
/** About one unit across, centred on 0. */
function outline(picture: Picture): THREE.Shape {
  const known = outlines.get(picture);
  if (known) return known;
  const s = new THREE.Shape();
  if (picture === 'star') {
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.22 : 0.52;
      const a = Math.PI / 2 + (i * Math.PI) / 5;
      if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    s.closePath();
  } else if (picture === 'heart') {
    s.moveTo(0, -0.48);
    s.bezierCurveTo(-0.2, -0.26, -0.52, -0.06, -0.5, 0.2);
    s.bezierCurveTo(-0.48, 0.5, -0.1, 0.52, 0, 0.24);
    s.bezierCurveTo(0.1, 0.52, 0.48, 0.5, 0.5, 0.2);
    s.bezierCurveTo(0.52, -0.06, 0.2, -0.26, 0, -0.48);
  } else if (picture === 'bell') {
    s.moveTo(-0.46, -0.3);
    s.bezierCurveTo(-0.28, -0.16, -0.32, 0.1, -0.25, 0.26);
    s.bezierCurveTo(-0.2, 0.4, -0.08, 0.42, -0.07, 0.44);
    s.lineTo(-0.07, 0.52);
    s.lineTo(0.07, 0.52);
    s.lineTo(0.07, 0.44);
    s.bezierCurveTo(0.08, 0.42, 0.2, 0.4, 0.25, 0.26);
    s.bezierCurveTo(0.32, 0.1, 0.28, -0.16, 0.46, -0.3);
    s.lineTo(0.12, -0.3);
    s.bezierCurveTo(0.12, -0.5, -0.12, -0.5, -0.12, -0.3);
    s.closePath();
  } else if (picture === 'fish') {
    s.moveTo(-0.55, 0);
    s.bezierCurveTo(-0.36, 0.34, 0.06, 0.34, 0.27, 0.06);
    s.lineTo(0.55, 0.28);
    s.lineTo(0.46, 0);
    s.lineTo(0.55, -0.28);
    s.lineTo(0.27, -0.06);
    s.bezierCurveTo(0.06, -0.34, -0.36, -0.34, -0.55, 0);
  } else if (picture === 'bird') {
    s.moveTo(-0.6, 0.16);
    s.lineTo(-0.42, 0.25);
    s.bezierCurveTo(-0.36, 0.42, -0.12, 0.42, -0.08, 0.2);
    s.bezierCurveTo(0.04, 0.14, 0.22, 0.12, 0.34, 0.02);
    s.lineTo(0.62, 0.16);
    s.lineTo(0.54, -0.1);
    s.bezierCurveTo(0.34, -0.36, 0, -0.42, -0.22, -0.26);
    s.bezierCurveTo(-0.4, -0.14, -0.44, 0, -0.42, 0.12);
    s.closePath();
  } else {
    s.absarc(0, 0, 0.5, Math.PI * 0.32, Math.PI * 1.68, false);
    s.bezierCurveTo(-0.12, -0.24, -0.12, 0.24, Math.cos(Math.PI * 0.32) * 0.5, Math.sin(Math.PI * 0.32) * 0.5);
  }
  outlines.set(picture, s);
  return s;
}

function trace(c: CanvasRenderingContext2D, picture: Picture, x: number, y: number, size: number) {
  c.beginPath();
  outline(picture).getPoints(20).forEach((p, i) => (i ? c.lineTo(x + p.x * size, y - p.y * size) : c.moveTo(x + p.x * size, y - p.y * size)));
  c.closePath();
}

const COLOUR: Record<Picture, string> = { star: '#c98a12', heart: '#a8321f', bell: '#8a6420', fish: '#2f6a86', bird: '#4b6b3c', moon: '#5b5a86' };

export function texture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const el = Object.assign(document.createElement('canvas'), { width: w, height: h });
  draw(el.getContext('2d')!);
  const map = new THREE.CanvasTexture(el);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
export const lit = (map: THREE.Texture, glow: number, roughness = 0.85) =>
  new THREE.MeshStandardMaterial({ map, roughness, emissiveMap: map, emissive: 0xffd9a8, emissiveIntensity: glow });

/** Pressed metal: the outline rounded over at its edges. Covers the shape's own x and y, from -0.7 to 0.7. */
const pressings = new Map<Picture, THREE.Texture>();
function pressed(picture: Picture): THREE.Texture {
  const known = pressings.get(picture);
  if (known) return known;
  const n = 192;
  const el = Object.assign(document.createElement('canvas'), { width: n, height: n });
  const c = el.getContext('2d', { willReadFrequently: true })!;
  c.fillRect(0, 0, n, n);
  c.lineJoin = 'round';
  trace(c, picture, n / 2, n / 2, n / 1.4);
  c.fillStyle = '#fff';
  c.fill();
  const steps = 14;
  for (let i = steps; i >= 0; i--) {
    const v = Math.round(255 * Math.sin((i / steps) * (Math.PI / 2)));
    c.lineWidth = 2 + i * 2.2;
    c.strokeStyle = `rgb(${v},${v},${v})`;
    c.stroke();
  }
  const image = c.getImageData(0, 0, n, n);
  let height = Float32Array.from({ length: n * n }, (_, i) => image.data[i * 4]! / 255);
  const at = (x: number, y: number) => height[Math.min(n - 1, Math.max(0, y)) * n + Math.min(n - 1, Math.max(0, x))]!;
  for (let pass = 0; pass < 3; pass++)
    height = height.map((_, i) => {
      const x = i % n;
      const y = (i / n) | 0;
      return (at(x, y) * 2 + at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1)) / 6;
    });
  for (let i = 0; i < n * n; i++) {
    const x = i % n;
    const y = (i / n) | 0;
    const across = (at(x - 1, y) - at(x + 1, y)) * 7;
    const up = (at(x, y + 1) - at(x, y - 1)) * 7;
    const k = 127 / Math.hypot(across, up, 1);
    image.data[i * 4] = across * k + 128;
    image.data[i * 4 + 1] = up * k + 128;
    image.data[i * 4 + 2] = k + 128;
    image.data[i * 4 + 3] = 255;
  }
  c.putImageData(image, 0, 0);
  const map = new THREE.CanvasTexture(el);
  map.repeat.setScalar(1 / 1.4);
  map.offset.setScalar(0.5);
  pressings.set(picture, map);
  return map;
}

/** Nothing here is in the bake, so each thing brings its own soft shadow, on a card just off the surface behind it. */
export function shadow(w: number, h: number, blur: number, opacity: number, picture?: Picture): THREE.Mesh {
  const W = w + blur * 4;
  const H = h + blur * 4;
  const k = 256 / Math.max(W, H);
  const map = texture(Math.round(W * k), Math.round(H * k), (c) => {
    // Draw the caster off the canvas and keep only its shadow.
    c.shadowColor = '#000';
    c.shadowBlur = blur * k * 2;
    c.shadowOffsetX = 1000;
    if (picture) {
      trace(c, picture, (W * k) / 2 - 1000, (H * k) / 2, w * k);
      c.fill();
    } else c.fillRect(blur * 2 * k - 1000, blur * 2 * k, w * k, h * k);
  });
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(W, H),
    new THREE.MeshBasicMaterial({ map, color: 0x0c0604, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  );
  mesh.renderOrder = 1;
  return mesh;
}

/** A flat frame with rounded corners, `rim` wide, standing `depth` out towards +z. */
export function frame(w: number, h: number, rim: number, depth: number, radius: number): THREE.ExtrudeGeometry {
  const ring = <T extends THREE.Path>(path: T, a: number, b: number, q: number) => {
    path.moveTo(-a + q, -b).lineTo(a - q, -b).absarc(a - q, -b + q, q, -Math.PI / 2, 0);
    path.lineTo(a, b - q).absarc(a - q, b - q, q, 0, Math.PI / 2);
    path.lineTo(-a + q, b).absarc(-a + q, b - q, q, Math.PI / 2, Math.PI);
    path.lineTo(-a, -b + q).absarc(-a + q, -b + q, q, Math.PI, Math.PI * 1.5);
    return path;
  };
  const shape = ring(new THREE.Shape(), w / 2, h / 2, radius);
  shape.holes.push(ring(new THREE.Path(), w / 2 - rim, h / 2 - rim, Math.max(0.0005, radius - rim)));
  const bevel = Math.min(rim, depth) * 0.22;
  return new THREE.ExtrudeGeometry(shape, { depth: depth - bevel, bevelEnabled: true, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 8 });
}

/** The drawing: six pictures, each with its number of knocks as dots. */
const drawing = (order: readonly Picture[]) =>
  texture(768, 1024, (c) => {
    c.fillStyle = '#f1e7cf';
    c.fillRect(0, 0, 768, 1024);
    for (let i = 0; i < 1600; i++) {
      c.fillStyle = `rgba(${i % 2 ? '90,60,20' : '255,250,230'},${Math.random() * 0.05})`;
      c.fillRect(Math.random() * 768, Math.random() * 1024, 1 + Math.random() * 8, 1 + Math.random() * 3);
    }
    const age = c.createRadialGradient(384, 512, 380, 384, 512, 700);
    age.addColorStop(0, 'rgba(150,100,40,0)');
    age.addColorStop(1, 'rgba(150,100,40,.28)');
    c.fillStyle = age;
    c.fillRect(0, 0, 768, 1024);
    c.fillStyle = '#2b2f45';
    c.textAlign = 'center';
    c.font = '700 104px Caveat, "Segoe Print", cursive';
    c.fillText(OPENING_WRITING.title, 384, 118);
    order.forEach((picture, i) => {
      const y = 205 + i * 118;
      c.lineJoin = 'round';
      c.lineWidth = 7;
      trace(c, picture, 170, y, 88);
      c.strokeStyle = c.fillStyle = COLOUR[picture];
      c.globalAlpha = 0.3;
      c.fill();
      // Coloured in by hand.
      c.save();
      c.clip();
      c.globalAlpha = 0.42;
      c.lineWidth = 6;
      c.beginPath();
      for (let k = -70; k < 70; k += 8) {
        c.moveTo(170 + k - 36, y + 62);
        c.lineTo(170 + k + 36 + ((k * k) % 7), y - 62);
      }
      c.stroke();
      c.restore();
      c.globalAlpha = 1;
      c.lineWidth = 7;
      trace(c, picture, 170, y, 88);
      c.stroke();
      c.fillStyle = '#2b2f45';
      for (let k = 0; k <= i; k++) {
        c.beginPath();
        c.arc(320 + k * 66 + ((k * 7 + i * 5) % 5) - 2, y + ((k * 11 + i * 3) % 7) - 3, 17, 0, 7);
        c.fill();
      }
    });
    c.font = '600 45px Caveat, "Segoe Print", cursive';
    const [first, second] = OPENING_WRITING.note.split(/(?<=door,) /);
    c.fillText(first!, 384, 922);
    c.fillText(second!, 384, 972);
  });

/** Nothing made here is in the bake, so a little self-light stands in for the light it would have caught. */
export const warm = (colour: number, glow: number, roughness: number, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color: colour, roughness, metalness, emissive: new THREE.Color(colour).multiply(new THREE.Color(0xffd9a8)), emissiveIntensity: glow });
const placed = (geometry: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x: number, y: number, z: number) => {
  const mesh = new THREE.Mesh(geometry, m);
  mesh.position.set(x, y, z);
  return mesh;
};
export const box = (w: number, h: number, d: number, m: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) => placed(new THREE.BoxGeometry(w, h, d), m, x, y, z);
export const rounded = (w: number, h: number, d: number, radius: number, m: THREE.Material, x = 0, y = 0, z = 0) => placed(new RoundedBoxGeometry(w, h, d, 3, radius), m, x, y, z);
export const rod = (top: number, bottom: number, length: number, m: THREE.Material, x = 0, y = 0, z = 0) => placed(new THREE.CylinderGeometry(top, bottom, length, 24), m, x, y, z);
/** The room's own oak, for things built in the browser. */
export function oakFrom(room: THREE.Object3D): THREE.MeshStandardMaterial {
  const oak = warm(0xffffff, 0.02, 0.7);
  room.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (m && !oak.map && (m.name === 'oak' || m.name.startsWith('timber.grey-oak')) && m.map) oak.map = m.map;
  });
  if (!oak.map) oak.color.set(0x6b4a30);
  return oak;
}
/** Box UVs in metres, so the grain is the same size on everything. */
export function planed(mesh: THREE.Mesh): THREE.Mesh {
  mesh.geometry.computeBoundingBox();
  const p = mesh.geometry.getAttribute('position');
  const n = mesh.geometry.getAttribute('normal');
  const uv = mesh.geometry.getAttribute('uv');
  const s = mesh.geometry.boundingBox!.getSize(new THREE.Vector3());
  const long = s.x >= s.y && s.x >= s.z ? 0 : s.y >= s.z ? 1 : 2;
  for (let i = 0; i < p.count; i++) {
    const a = [p.getX(i), p.getY(i), p.getZ(i)];
    const f = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    const flat = f.indexOf(Math.max(...f));
    const across = [0, 1, 2].find((k) => k !== long && k !== flat)!;
    uv.setXY(i, a[flat === long ? (long + 1) % 3 : long]!, a[flat === long ? (long + 2) % 3 : across]!);
  }
  return mesh;
}
/** A small old brass key, its bow up. */
export function makeKey(): THREE.Group {
  const brass = warm(0xb08d57, 0.08, 0.32, 0.85);
  const key = new THREE.Group();
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.004, 10, 28), brass);
  bow.position.y = 0.05;
  key.add(bow, rod(0.003, 0.003, 0.052, brass, 0, 0.011, 0), rod(0.005, 0.005, 0.004, brass, 0, 0.032, 0), box(0.012, 0.005, 0.003, brass, 0.007, -0.011, 0), box(0.009, 0.005, 0.003, brass, 0.006, -0.002, 0));
  return key;
}

const COVER_DEPTH = 0.05;
const DIGIT = (Math.PI * 2) / 10;

export function createOpening({ role, puzzle, scene, room, audio, puff, addTarget, onIntent, onToggleMute, addSpot, hasKey }: Deps) {
  const other: Role = role === 'living' ? 'kitchen' : 'living';
  const place = PLACE[role];
  const doorAt = vec(place.wall - 0.06, 1.35, place.door);
  let state: OpeningState | null = null;

  const brass = warm(0xb08d57, 0.08, 0.32, 0.85);
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d1c1a, roughness: 0.6 });
  const rust = warm(0x8f4128, 0.1, 0.38);
  const green = warm(0x2f4238, 0.18, 0.4);
  const twine = warm(0x8a7350, 0.06, 0.95);

  // --- things to count ---
  const metals = new Map<Picture, THREE.Material[]>();
  const metal = (picture: Picture) => {
    let pair = metals.get(picture);
    if (!pair) {
      const side = role === 'living' ? warm(0xc9a25e, 0.1, 0.36, 0.7) : warm(0xb87c5c, 0.07, 0.34, 0.75);
      const front = side.clone();
      front.normalMap = pressed(picture);
      metals.set(picture, (pair = [front, side]));
    }
    return pair;
  };
  /** Painted in the drawing's colours, so that against pale brick they stand out from the wall and from each other. */
  const painted = (picture: Picture) => {
    let pair = metals.get(picture);
    if (!pair) {
      const side = warm(new THREE.Color(COLOUR[picture]).getHex(), 0.2, 0.42, 0.1);
      const front = side.clone();
      front.normalMap = pressed(picture);
      metals.set(picture, (pair = [front, side]));
    }
    return pair;
  };
  const swinging: { pivot: THREE.Group; phase: number }[] = [];
  const along = ({ from, to, sag }: (typeof STRINGS)[Role][number], t: number) => from.clone().lerp(to, t).add(vec(0, -sag * 4 * t * (1 - t), 0));
  for (const string of STRINGS[role]) {
    const { from, to, sag } = string;
    const curve = new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => along(string, i / 12)));
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, sag ? 0.0028 : 0.005, 8), sag ? twine : brass));
    addSpot(from.clone().lerp(to, 0.5).add(vec(0, -sag * 0.6 - 0.1, 0)), from.distanceTo(to) + 0.1, 0.45, Math.abs(from.x - to.x) > 0.1 ? 'south' : 'east');
  }
  {
    // Every picture hangs on both strings, so nobody can finish counting from one spot.
    const hanging = Object.entries(puzzle.hanging[role]) as [Picture, number][];
    const [first, second] = STRINGS[role] as unknown as [{ room: number }, { room: number }];
    const onSecond = hanging.map(([, n]) => THREE.MathUtils.clamp(Math.round((n * second.room) / (first.room + second.room)), n > 1 ? 1 : 0, n - 1));
    for (const string of STRINGS[role]) {
      const { from, to, wall } = string;
      const items = arrange(Object.fromEntries(hanging.map(([picture, n], i) => [picture, string === second ? onSecond[i]! : n - onSecond[i]!])));
      const size = Math.min(role === 'living' ? 0.16 : 0.13, (from.distanceTo(to) / Math.max(1, items.length)) * 0.72);
      const facing = Math.atan2(to.z - from.z, to.x - from.x);
      items.forEach((picture, i) => {
        const shape = new THREE.ExtrudeGeometry(outline(picture), { depth: 0.03, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.035, bevelSegments: 4, curveSegments: 14 });
        shape.scale(size, size, size);
        const body = new THREE.Mesh(shape, role === 'living' ? painted(picture) : metal(picture));
        body.position.y = -0.045 - size * 0.5;
        const pivot = new THREE.Group();
        pivot.add(body, box(0.0018, 0.05, 0.0018, twine, 0, -0.025, 0));
        if (wall) {
          const cast = shadow(size, size, 0.02, 0.5, picture);
          cast.position.set(0.012, body.position.y - 0.022, -0.02);
          pivot.add(cast);
        }
        pivot.position.copy(along(string, (i + 0.5) / items.length));
        pivot.rotation.y = -facing;
        scene.add(pivot);
        swinging.push({ pivot, phase: i * 1.7 });
      });
    }
  }

  // --- the drawing beside the door ---
  const chart = new THREE.Group();
  // Pinned at the top, so the bottom corners lift a little.
  const curl = new THREE.PlaneGeometry(0.36, 0.48, 12, 16);
  const points = curl.getAttribute('position');
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i) / 0.18;
    const down = 0.5 - points.getY(i) / 0.48;
    points.setZ(i, 0.0015 + 0.014 * down ** 3 * x * x + 0.003 * down);
  }
  curl.computeVertexNormals();
  const page = new THREE.Mesh(curl, lit(drawing(puzzle.chart), 0.14));
  page.position.set(0, -0.24, 0.003);
  page.renderOrder = 2; // its own shadow is drawn before it, or shows through from far away
  const pin = new THREE.Mesh(new THREE.SphereGeometry(0.009, 20, 14), brass);
  pin.scale.z = 0.6;
  pin.position.set(0, -0.018, 0.005);
  const chartShadow = shadow(0.35, 0.47, 0.014, 0.6);
  chartShadow.position.set(0.005, -0.25, 0.0005);
  chart.add(page, pin, chartShadow);
  chart.position.copy(place.chart).add(vec(0, 0.24, 0));
  chart.rotation.y = -Math.PI / 2; // faces into the room, and still reads left to right
  scene.add(chart);
  addSpot(place.chart, 0.4, 0.52, 'west');

  // --- the tin ---
  const W = 0.3;
  const H = 0.17;
  const D = 0.15;
  const tin = new THREE.Group();
  tin.position.copy(place.tin);
  tin.rotation.y = -Math.PI / 2;
  scene.add(tin);
  addSpot(place.tin.clone().add(vec(0, 0.11, 0)), 0.42, 0.36, 'west', 0.16);
  const under = shadow(W, D, 0.018, 0.75);
  under.rotation.x = -Math.PI / 2;
  under.position.y = 0.001;
  tin.add(under);
  if (place.shelf) {
    const board = planed(rounded(0.46, 0.03, 0.22, 0.005, oakFrom(room), 0, -0.015, 0.02));
    tin.add(board);
    for (const x of [-0.17, 0.17]) tin.add(rounded(0.018, 0.12, 0.006, 0.002, brass, x, -0.09, -0.118), rounded(0.018, 0.006, 0.17, 0.002, brass, x, -0.033, -0.035));
    const below = shadow(0.44, 0.1, 0.035, 0.5);
    below.position.set(0, -0.075, -0.1235);
    tin.add(below);
  }
  const front = (pictures: readonly Picture[]) =>
    texture(1200, 680, (c) => {
      c.fillStyle = '#2f4238';
      c.fillRect(0, 0, 1200, 680);
      c.strokeStyle = '#b08d57';
      c.lineWidth = 7;
      c.beginPath();
      c.roundRect(44, 40, 1112, 600, 46);
      c.stroke();
      pictures.forEach((picture, i) => {
        trace(c, picture, 240 + i * 360, 186, 178);
        c.fillStyle = '#e8d2a0';
        c.fill();
      });
    });
  const face = lit(front(puzzle.tin[role]), 0.18, 0.4);
  // Hollow, so the walkie-talkie can stand in it.
  const walls = frame(W, D, 0.005, H, 0.016);
  walls.rotateX(-Math.PI / 2);
  const base = rounded(W + 0.008, 0.01, D + 0.008, 0.004, brass, 0, 0.005, 0);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.034, H - 0.012), face);
  panel.position.set(0, H / 2 + 0.003, D / 2 + 0.0006);
  tin.add(new THREE.Mesh(walls, green), base, panel);
  const lid = new THREE.Group();
  const lip = new THREE.Mesh(frame(W + 0.015, D + 0.015, 0.009, 0.004, 0.012).rotateX(-Math.PI / 2), brass);
  lip.position.set(0, -0.0055, D / 2);
  lid.position.set(0, H, -D / 2);
  lid.add(
    rounded(W + 0.012, 0.024, D + 0.012, 0.009, green, 0, 0.007, D / 2),
    lip,
  );
  tin.add(lid);
  const digits = texture(1024, 128, (c) => {
    c.fillStyle = '#efe4c8';
    c.fillRect(0, 0, 1024, 128);
    c.fillStyle = '#1d1c1a';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'bold 84px Georgia, serif';
    for (let n = 0; n < 10; n++) {
      c.save();
      c.translate((n + 0.5) * 102.4, 64);
      c.rotate(-Math.PI / 2);
      c.fillText(String(n), 0, 4);
      c.restore();
    }
  });
  /** Out of reach once the tin is open. */
  const tinHits: THREE.Object3D[] = [];
  const wheels = [0, 1, 2].map((index) => {
    const geometry = new THREE.CylinderGeometry(0.032, 0.032, 0.036, 60, 1, true);
    geometry.rotateZ(-Math.PI / 2);
    const wheel = new THREE.Mesh(geometry, lit(digits, 0.2, 0.55));
    const x = (index - 1) * 0.09;
    wheel.position.set(x, 0.058, D / 2 - 0.022);
    const bezel = new THREE.Mesh(frame(0.052, 0.062, 0.0075, 0.006, 0.008), brass);
    bezel.position.set(x, 0.058, D / 2);
    // The slot the wheel turns in.
    const slot = box(0.04, 0.05, 0.001, dark, x, 0.058, D / 2 + 0.0008);
    tin.add(wheel, bezel, slot);
    const at = tin.localToWorld(vec(x, 0.058, D / 2 + 0.01));
    tinHits.push(addTarget(at, [0.05, 0.085, 0.07], '', () => onIntent({ type: 'tin/turn', index })));
    return { wheel, turned: 0, to: 0 };
  });
  const latch = new THREE.Group();
  latch.position.set(0, 0, D + 0.009);
  latch.add(rounded(0.042, 0.022, 0.006, 0.0025, brass, 0, 0.005, 0), rounded(0.022, 0.006, 0.012, 0.0025, brass, 0, 0, 0.004));
  lid.add(latch);
  tin.updateMatrixWorld(true);
  tinHits.push(addTarget(tin.localToWorld(vec(0, H, D / 2 + 0.01)), [0.06, 0.05, 0.12], '', () => onIntent({ type: 'tin/try' })));

  // --- the walkie-talkie, ---
  const radio = new THREE.Group();
  const grille = lit(
    texture(176, 176, (c) => {
      c.fillStyle = '#1d1c1a';
      c.fillRect(0, 0, 176, 176);
      c.fillStyle = '#050505';
      for (let y = 18; y < 160; y += 22) c.fillRect(16, y, 144, 11);
      c.fillStyle = '#5a5348';
      for (let y = 29; y < 170; y += 22) c.fillRect(16, y, 144, 2);
    }),
    0.15,
    0.5,
  );
  const speaker = new THREE.Mesh(new THREE.PlaneGeometry(0.044, 0.044), grille);
  speaker.position.set(0, 0.084, 0.0164);
  const speakerRim = new THREE.Mesh(frame(0.05, 0.05, 0.0035, 0.002, 0.005), brass);
  speakerRim.position.set(0, 0.084, 0.016);
  radio.add(
    rounded(0.064, 0.13, 0.032, 0.008, rust, 0, 0.065, 0),
    speaker,
    speakerRim,
    rod(0.0075, 0.0085, 0.012, dark, 0.018, 0.135, 0), // aerial socket
    rod(0.0022, 0.0042, 0.1, dark, 0.018, 0.19, 0),
    rod(0.0036, 0.0036, 0.006, brass, 0.018, 0.242, 0),
    rod(0.008, 0.009, 0.011, brass, -0.016, 0.134, 0), // volume
    rounded(0.005, 0.036, 0.014, 0.002, dark, -0.033, 0.085, 0), // press to talk
  );
  const lampMaterial = new THREE.MeshStandardMaterial({ color: 0x16240f, emissive: 0x7dff6a, emissiveIntensity: 0 });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.005, 12, 8), lampMaterial);
  lamp.position.set(-0.019, 0.1175, 0.016);
  radio.add(lamp);
  let muted = false;
  /** Out of reach until both tins are open. */
  const radioHit = addTarget(tin.localToWorld(vec(-0.06, H + 0.04, 0)), [0.08, 0.2, 0.085], () => (muted ? 'Unmute' : 'Mute'), onToggleMute);
  radioHit.layers.set(1);
  radio.position.set(-0.06, 0.008, 0);
  tin.add(radio);
  // --- the door: every press is one knock ---
  addTarget(vec(place.wall - 0.03, 1.02, place.door), [0.1, 2, 0.84], 'Knock', () => onIntent({ type: 'door/knock' }));
  const dust = Array.from({ length: 5 }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, opacity: 0, color: 0xd8cdb8 }));
    s.position.copy(doorAt).add(vec(-0.03, 0, (i - 2) * 0.14));
    scene.add(s);
    return s;
  });

  // --- the cover on the breaker panel ---
  let cover: THREE.Group | null = null;
  let coverKey: THREE.Group | null = null;
  let coverHit: THREE.Object3D | null = null;
  if (role === 'living') {
    cover = new THREE.Group();
    cover.position.set(2.165, 1.45, -2.335 + COVER_DEPTH);
    // The lamp above falls down its front.
    const fall = texture(4, 256, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, '#fff');
      g.addColorStop(0.35, '#8a8a8a');
      g.addColorStop(1, '#2c2c2c');
      c.fillStyle = g;
      c.fillRect(0, 0, 4, 256);
    });
    const enamel = warm(0x2f4238, 0.75, 0.42);
    enamel.emissiveMap = fall;
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.49), enamel);
    sheet.position.set(-0.415, 0, 0.001);
    const back = box(0.825, 0.515, 0.002, green, -0.415, 0, -0.005);
    // Deep enough to clear the levers behind it.
    const sides = new THREE.Mesh(frame(0.84, 0.53, 0.012, COVER_DEPTH, 0.008), green);
    sides.position.set(-0.415, 0, -COVER_DEPTH + 0.004);
    const stile = frame(0.84, 0.53, 0.05, 0.01, 0.008);
    const spread = stile.getAttribute('uv');
    const place3 = stile.getAttribute('position');
    for (let i = 0; i < spread.count; i++) spread.setXY(i, 0.5, place3.getY(i) / 0.53 + 0.5);
    const border = new THREE.Mesh(stile, enamel);
    border.position.set(-0.415, 0, 0.001);
    const bead = new THREE.Mesh(frame(0.744, 0.434, 0.004, 0.006, 0.003), brass);
    bead.position.set(-0.415, 0, 0.001);
    cover.add(sheet, back, sides, border, bead);
    for (const y of [-0.17, 0.17]) cover.add(rod(0.007, 0.007, 0.07, brass, 0.008, y, 0.004), rod(0.004, 0.004, 0.08, brass, 0.008, y, 0.004));
    const escutcheon = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.019, 0.006, 40), brass);
    escutcheon.rotation.x = Math.PI / 2;
    escutcheon.position.set(-0.807, 0, 0.013);
    const hole = box(0.005, 0.016, 0.002, dark, -0.807, -0.004, 0.0158);
    const bolt = new THREE.Mesh(new THREE.CircleGeometry(0.005, 20), dark);
    bolt.position.set(-0.807, 0.004, 0.0168);
    coverKey = makeKey();
    coverKey.rotation.x = -Math.PI / 2;
    coverKey.position.set(-0.807, 0, 0.032);
    coverKey.visible = false;
    cover.add(escutcheon, hole, bolt, coverKey);
    scene.add(cover);
    coverHit = addTarget(vec(1.75, 1.45, -2.3 + COVER_DEPTH), [0.84, 0.53, 0.06], () => (hasKey() ? 'Unlock' : 'Locked'), () => {
      if (hasKey()) onIntent({ type: 'panel/unlock' });
      else {
        rattle = 1;
        audio.play('switch_off', { position: vec(1.4, 1.45, -2.3), gain: 0.5, rate: 0.8 });
      }
    });
  }

  let thud = 0;
  let shake = 0;
  let rattle = 0;
  let lidAt = 0;
  let coverAt = 0;

  return {
    setMuted(now: boolean) {
      if (now === muted) return;
      muted = now;
      lampMaterial.emissive.set(muted ? 0xff2a14 : 0x7dff6a);
      audio.play('switch_on', { position: place.tin, gain: 0.35, rate: muted ? 1.1 : 1.7 });
    },
    apply(next: OpeningState, initial: boolean) {
      const last = initial ? null : state;
      state = next;
      if (last) {
        if (next.knocks[role] > last.knocks[role]) audio.play('knock', { position: doorAt });
        if (next.knocks[other] > last.knocks[other]) {
          audio.play('knock_far', { position: doorAt });
          thud = 1;
        }
        if (next.tries[role] > last.tries[role]) {
          if (next.open[role]) audio.play('fuse_reset', { position: place.tin, gain: 0.7, rate: 1.3 });
          else {
            shake = 1;
            audio.play('switch_off', { position: place.tin, gain: 0.7, rate: 0.9 });
          }
        }
        if (canTalk(next) && !canTalk(last)) audio.play('radio_tune_on', { position: place.tin });
        if (next.panelOpen && !last.panelOpen) audio.play('switch_on', { position: vec(1.4, 1.45, -2.3), rate: 0.8 });
      }
      wheels.forEach((w, i) => {
        const n = next.wheels[role][i]!;
        const steps = (((n - Math.round(w.to)) % 10) + 10) % 10;
        w.to += steps;
        if (last && steps) audio.play('hover', { position: place.tin, gain: 2 });
        if (!last) w.turned = w.to;
      });
      if (!last) {
        lidAt = next.open[role] ? 1 : 0;
        coverAt = next.panelOpen ? 1 : 0;
      }
      if (coverKey) coverKey.visible = next.panelOpen;
      // The pointer passes straight through anything off layer 0, to what is behind it.
      coverHit?.layers.set(next.panelOpen ? 1 : 0);
      radioHit.layers.set(canTalk(next) ? 0 : 1);
      for (const hit of tinHits) hit.layers.set(next.open[role] ? 1 : 0);
    },
    update(dt: number, now: number) {
      const toward = (from: number, to: number, rate: number) => to + (from - to) * Math.exp(-rate * dt);
      for (const { pivot, phase } of swinging) pivot.rotation.z = Math.sin(now * 0.9 + phase) * 0.025;
      for (const w of wheels) {
        w.turned = toward(w.turned, w.to, 16);
        w.wheel.rotation.x = WHEEL_ZERO + w.turned * DIGIT * WHEEL_WAY;
      }
      shake = Math.max(0, shake - dt * 3);
      tin.position.z = place.tin.z + Math.sin(now * 55) * 0.004 * shake;
      thud = Math.max(0, thud - dt * 1.6);
      chart.rotation.x = 0;
      chart.children[0]!.rotation.z = Math.sin(now * 26) * 0.03 * thud;
      dust.forEach((s, i) => {
        const t = 1 - thud;
        s.position.y = doorAt.y + 0.14 * ((i * 2) % 5) - 0.2 - t * 0.35;
        s.scale.setScalar(0.12 + t * 0.35);
        s.material.opacity = thud > 0 ? 0.15 * Math.sin(Math.PI * Math.min(1, t * 1.4 + 0.12)) * thud : 0;
      });
      lidAt = toward(lidAt, state?.open[role] ? 1 : 0, 5);
      lid.rotation.x = -1.9 * lidAt;
      radio.position.y = 0.008 + 0.075 * lidAt;
      radio.visible = lidAt > 0.01;
      lampMaterial.emissiveIntensity = state && canTalk(state) ? (muted ? 4 : 5) : state?.open[role] ? 1.6 + 1.6 * Math.sin(now * 5) : 0;
      if (cover) {
        rattle = Math.max(0, rattle - dt * 3);
        coverAt = toward(coverAt, state?.panelOpen ? 1 : 0, 3.5);
        cover.rotation.y = 2.75 * coverAt + Math.sin(now * 50) * 0.006 * rattle;
      }
    },
  };
}

/** The wheel's turn that puts 0 at the front, tipped up a little towards the player's eyes, and which way counts up. */
const WHEEL_ZERO = -0.5 * DIGIT - 0.14;
const WHEEL_WAY = -1;
