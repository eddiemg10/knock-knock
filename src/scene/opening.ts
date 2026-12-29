import * as THREE from 'three';
import type { Intent, OpeningState, Role } from '../core/types';
import { CHART, HANGING, OPENING_WRITING, TIN, canTalk, type Picture } from '../puzzles/opening';
import type { CabinAudio } from './audio';

/**
 * The opening puzzle in 3D: the door to knock on, the drawing, the tin, the
 * things to count and the cover on the breaker panel. All of it is built here,
 * so the baked rooms do not change. Only the shapes and how many there are
 * belong to the puzzle; the rest is looks.
 */

type AddTarget = (at: THREE.Vector3, size: [number, number, number], name: string | (() => string), press: () => void) => THREE.Object3D;
interface Deps {
  role: Role;
  scene: THREE.Scene;
  audio: CabinAudio;
  puff: THREE.Texture;
  addTarget: AddTarget;
  onIntent(intent: Intent): void;
}

const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Where things are. Both doors are on the east wall, which is x = wall. */
const PLACE = {
  living: { wall: 3, door: 1.35, chart: vec(2.985, 1.62, 0.44), tin: vec(2.86, 1.07, 0.44), shelf: true },
  kitchen: { wall: 2.4, door: -0.3, chart: vec(2.39, 1.62, 0.47), tin: vec(2.17, 0.869, 0.86), shelf: false },
} as const;

/** Strings of ornaments: from, to, how far they hang, and what is on them in order. Counts must add up to HANGING. */
const STRINGS: Record<Role, { from: THREE.Vector3; to: THREE.Vector3; sag: number; items: Picture[] }[]> = {
  living: [
    { from: vec(-1.36, 2.36, -2.07), to: vec(0.36, 2.36, -2.07), sag: 0.17, items: ['bird', 'star', 'bird', 'bell', 'star', 'bird', 'bell'] },
    { from: vec(-2.79, 2.32, 0.98), to: vec(-2.79, 2.32, -0.88), sag: 0.15, items: ['bird', 'star', 'bird', 'star', 'bird'] },
  ],
  kitchen: [
    { from: vec(-1.92, 1.505, -1.785), to: vec(-0.72, 1.505, -1.785), sag: 0, items: ['heart', 'fish', 'heart', 'moon', 'fish', 'heart'] },
    { from: vec(-2.3, 2.16, -0.12), to: vec(-2.3, 2.16, -1.36), sag: 0.12, items: ['heart', 'moon', 'fish', 'heart'] },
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

function texture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const el = Object.assign(document.createElement('canvas'), { width: w, height: h });
  draw(el.getContext('2d')!);
  const map = new THREE.CanvasTexture(el);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
const lit = (map: THREE.Texture, glow: number, roughness = 0.85) =>
  new THREE.MeshStandardMaterial({ map, roughness, emissiveMap: map, emissive: 0xffd9a8, emissiveIntensity: glow });

/** The drawing: six pictures, each with its number of knocks as dots. */
const drawing = () =>
  texture(768, 1024, (c) => {
    c.fillStyle = '#f1e7cf';
    c.fillRect(0, 0, 768, 1024);
    c.fillStyle = '#2b2f45';
    c.textAlign = 'center';
    c.font = '700 104px Caveat, "Segoe Print", cursive';
    c.fillText(OPENING_WRITING.title, 384, 118);
    CHART.forEach((picture, i) => {
      const y = 205 + i * 118;
      c.lineJoin = 'round';
      c.lineWidth = 7;
      trace(c, picture, 170, y, 88);
      c.strokeStyle = c.fillStyle = COLOUR[picture];
      c.globalAlpha = 0.55;
      c.fill();
      c.globalAlpha = 1;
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

const DIGIT = (Math.PI * 2) / 10;

export function createOpening({ role, scene, audio, puff, addTarget, onIntent }: Deps) {
  const other: Role = role === 'living' ? 'kitchen' : 'living';
  const place = PLACE[role];
  const doorAt = vec(place.wall - 0.06, 1.35, place.door);
  let state: OpeningState | null = null;

  const brass = new THREE.MeshStandardMaterial({ color: 0xb08d57, metalness: 0.85, roughness: 0.35, emissive: 0x3a2a12, emissiveIntensity: 0.35 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d1c1a, roughness: 0.6 });
  const rust = new THREE.MeshStandardMaterial({ color: 0x8f4128, roughness: 0.45, metalness: 0.2, emissive: 0x8f4128, emissiveIntensity: 0.1 });
  const green = new THREE.MeshStandardMaterial({ color: 0x2f4238, roughness: 0.5, emissive: 0x2f4238, emissiveIntensity: 0.15 });
  const oak = new THREE.MeshStandardMaterial({ color: 0x6b4a30, roughness: 0.75, emissive: 0x6b4a30, emissiveIntensity: 0.04 });
  const box = (w: number, h: number, d: number, m: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    return mesh;
  };

  // --- things to count ---
  const metal = (colour: number) => new THREE.MeshStandardMaterial({ color: colour, metalness: 0.6, roughness: 0.4, emissive: colour, emissiveIntensity: 0.16 });
  const tinted = role === 'living' ? metal(0xc9a25e) : metal(0xc0764a);
  const swinging: { pivot: THREE.Group; phase: number }[] = [];
  for (const { from, to, sag, items } of STRINGS[role]) {
    const at = (t: number) => from.clone().lerp(to, t).add(vec(0, -sag * 4 * t * (1 - t), 0));
    const curve = new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => at(i / 12)));
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, sag ? 0.0025 : 0.005, 6), sag ? dark : brass));
    const facing = Math.atan2(to.z - from.z, to.x - from.x);
    items.forEach((picture, i) => {
      const size = 0.13;
      const shape = new THREE.ExtrudeGeometry(outline(picture), { depth: 0.05, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 14 });
      shape.scale(size, size, size);
      const body = new THREE.Mesh(shape, tinted);
      body.position.y = -0.045 - size * 0.5;
      const pivot = new THREE.Group();
      pivot.add(body, box(0.0018, 0.05, 0.0018, dark, 0, -0.025, 0));
      pivot.position.copy(at((i + 0.5) / items.length));
      pivot.rotation.y = -facing;
      scene.add(pivot);
      swinging.push({ pivot, phase: i * 1.7 });
    });
  }

  // --- the drawing beside the door ---
  const edge = new THREE.MeshStandardMaterial({ color: 0xcdbf9d, roughness: 0.9 });
  const chart = new THREE.Group();
  chart.add(box(0.36, 0.48, 0.002, [edge, edge, edge, edge, lit(drawing(), 0.2), edge], 0, -0.24, 0));
  const pin = new THREE.Mesh(new THREE.SphereGeometry(0.009, 16, 12), rust);
  pin.position.set(0, -0.018, 0.005);
  chart.add(pin);
  chart.position.copy(place.chart).add(vec(0, 0.24, 0));
  chart.rotation.y = -Math.PI / 2; // faces into the room, and still reads left to right
  scene.add(chart);

  // --- the tin ---
  const W = 0.3;
  const H = 0.17;
  const D = 0.15;
  const tin = new THREE.Group();
  tin.position.copy(place.tin);
  tin.rotation.y = -Math.PI / 2;
  scene.add(tin);
  if (place.shelf) {
    tin.add(box(0.46, 0.028, 0.22, oak, 0, -0.014, 0.02));
    for (const x of [-0.17, 0.17]) tin.add(box(0.02, 0.1, 0.02, brass, x, -0.07, -0.1), box(0.02, 0.02, 0.15, brass, x, -0.036, -0.03));
  }
  const face = lit(
    texture(1200, 680, (c) => {
      c.fillStyle = '#2f4238';
      c.fillRect(0, 0, 1200, 680);
      c.strokeStyle = '#b08d57';
      c.lineWidth = 10;
      c.strokeRect(24, 24, 1152, 632);
      TIN[role].forEach((picture, i) => {
        trace(c, picture, 240 + i * 360, 170, 190);
        c.fillStyle = '#e8d2a0';
        c.fill();
      });
    }),
    0.3,
    0.5,
  );
  // Hollow, so the walkie-talkie can stand in it.
  tin.add(
    box(W, H, 0.006, [green, green, green, green, face, green], 0, H / 2, D / 2),
    box(W, H, 0.006, green, 0, H / 2, -D / 2),
    box(0.006, H, D, green, -W / 2, H / 2, 0),
    box(0.006, H, D, green, W / 2, H / 2, 0),
    box(W, 0.006, D, dark, 0, 0.003, 0),
  );
  const lid = new THREE.Group();
  lid.position.set(0, H, -D / 2);
  lid.add(box(W + 0.01, 0.014, D + 0.012, green, 0, 0.007, D / 2));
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
  const wheels = TIN[role].map((_, index) => {
    const geometry = new THREE.CylinderGeometry(0.032, 0.032, 0.036, 60, 1, true);
    geometry.rotateZ(-Math.PI / 2);
    const wheel = new THREE.Mesh(geometry, lit(digits, 0.3, 0.6));
    const x = (index - 1) * 0.09;
    wheel.position.set(x, 0.058, D / 2 - 0.022);
    tin.add(wheel, box(0.004, 0.05, 0.022, brass, x - 0.021, 0.058, D / 2 + 0.008), box(0.004, 0.05, 0.022, brass, x + 0.021, 0.058, D / 2 + 0.008));
    const at = tin.localToWorld(vec(x, 0.058, D / 2 + 0.01));
    tinHits.push(addTarget(at, [0.05, 0.085, 0.07], '', () => onIntent({ type: 'tin/turn', index })));
    return { wheel, turned: 0, to: 0 };
  });
  const latch = box(0.07, 0.022, 0.014, brass, 0, H + 0.004, D / 2 + 0.01);
  tin.add(latch);
  tin.updateMatrixWorld(true);
  tinHits.push(addTarget(tin.localToWorld(vec(0, H, D / 2 + 0.01)), [0.06, 0.05, 0.12], '', () => onIntent({ type: 'tin/try' })));

  // --- the walkie-talkie, and the panel key in the living room's tin ---
  const radio = new THREE.Group();
  radio.add(box(0.062, 0.13, 0.032, rust, 0, 0.065, 0), box(0.044, 0.04, 0.003, dark, 0, 0.09, 0.0175), box(0.01, 0.11, 0.01, dark, 0.02, 0.185, 0));
  const lampMaterial = new THREE.MeshStandardMaterial({ color: 0x16240f, emissive: 0x7dff6a, emissiveIntensity: 0 });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.005, 12, 8), lampMaterial);
  lamp.position.set(-0.018, 0.122, 0.017);
  radio.add(lamp);
  radio.position.set(-0.06, 0.008, 0);
  tin.add(radio);
  const makeKey = () => {
    const key = new THREE.Group();
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.004, 10, 28), brass);
    bow.position.y = 0.05;
    key.add(bow, box(0.006, 0.05, 0.006, brass, 0, 0.012, 0), box(0.014, 0.006, 0.004, brass, 0.008, -0.006, 0));
    return key;
  };
  const key = makeKey();
  key.position.set(0.075, 0.125, 0.02);
  key.visible = false;
  tin.add(key);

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
    cover.position.set(2.165, 1.45, -2.335);
    const plate = box(0.83, 0.52, 0.016, green, -0.415, 0, 0);
    const rim = new THREE.MeshStandardMaterial({ color: 0x5c3d24, roughness: 0.6, emissive: 0x5c3d24, emissiveIntensity: 0.12 });
    cover.add(plate, box(0.83, 0.03, 0.026, rim, -0.415, 0.25, 0), box(0.83, 0.03, 0.026, rim, -0.415, -0.25, 0), box(0.03, 0.52, 0.026, rim, -0.815, 0, 0), box(0.03, 0.52, 0.026, rim, -0.015, 0, 0));
    const escutcheon = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.006, 32), brass);
    escutcheon.rotation.x = Math.PI / 2;
    escutcheon.position.set(-0.755, 0, 0.011);
    const hole = box(0.007, 0.02, 0.002, dark, -0.755, -0.004, 0.0145);
    const bolt = new THREE.Mesh(new THREE.CircleGeometry(0.007, 20), dark);
    bolt.position.set(-0.755, 0.006, 0.0147);
    coverKey = makeKey();
    coverKey.rotation.x = -Math.PI / 2;
    coverKey.position.set(-0.755, 0, 0.03);
    coverKey.visible = false;
    cover.add(escutcheon, hole, bolt, coverKey);
    scene.add(cover);
    coverHit = addTarget(vec(1.75, 1.45, -2.3), [0.83, 0.52, 0.06], () => (state?.open.living ? 'Unlock' : 'Locked'), () => {
      onIntent({ type: 'panel/unlock' });
      if (!state?.open.living) {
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
      key.visible = role === 'living' && next.open.living && !next.panelOpen;
      if (coverKey) coverKey.visible = next.panelOpen;
      // The pointer passes straight through anything off layer 0, to what is behind it.
      coverHit?.layers.set(next.panelOpen ? 1 : 0);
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
      radio.visible = key.visible || lidAt > 0.01;
      lampMaterial.emissiveIntensity = state && canTalk(state) ? 5 : state?.open[role] ? 1.6 + 1.6 * Math.sin(now * 5) : 0;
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

if (import.meta.env.DEV)
  for (const role of ['living', 'kitchen'] as const)
    for (const [picture, n] of Object.entries(HANGING[role]))
      console.assert(STRINGS[role].flatMap((s) => s.items).filter((p) => p === picture).length === n, `${role}: hang ${n} of ${picture}`);
