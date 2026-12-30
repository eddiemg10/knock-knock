import * as THREE from 'three';
import type { Role } from '../core/types';
import type { LampLight } from './materials';
import { box, oakFrom, rod, rounded, shadow, texture, warm } from './opening';

/**
 * Grandad's icing arm: a handle beside the door in the living room, and an icing
 * nozzle in the kitchen that copies it over the cake. Only the look and the
 * movement. Who may pull it, and what comes out, is decided in icing.ts.
 */
export interface Arm {
  /** The middle of the board or of the cake's top, in the world. */
  at: THREE.Vector3;
  /** Right and down in the picture. */
  u: THREE.Vector3;
  v: THREE.Vector3;
  /** Of the cake's top, or of the same circle on the board, in metres. */
  radius: number;
  /** Where the tip is, in radii from the middle. */
  set(x: number, y: number, held: boolean): void;
  /** Kitchen: out over the cake, or folded back against the wall. The living room's handle is always out. */
  show(on: boolean): void;
  update(dt: number): void;
  /** Kitchen: the top of the cake, square, for the pattern and the icing. */
  top: THREE.CanvasTexture | null;
  /** What the player takes hold of, or the nozzle. */
  handle: THREE.Object3D;
}
interface Deps {
  role: Role;
  scene: THREE.Scene;
  room: THREE.Object3D;
  lamplight: LampLight;
}
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const lathe = (points: readonly (readonly [number, number])[], m: THREE.Material) => new THREE.Mesh(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 48), m);

/** Everything is built flat: x to the right, y up in the picture, z towards whoever looks at it. */
const SIDE = {
  living: { at: vec(3, 1.35, 2.2), u: vec(0, 0, 1), v: vec(0, -1, 0), radius: 0.17, pivot: [0, 0.262], bone: 0.222, high: 0.05, thick: 0.0062, home: [0, 0] },
  kitchen: { at: vec(1.0, 1.0998, -1.62), u: vec(1, 0, 0), v: vec(0, 0, 1), radius: 0.1, pivot: [0.13, 0.338], bone: 0.236, high: 0.058, thick: 0.0052, home: [0.135, 0.268] },
} as const;

export function createArm({ role, scene, room, lamplight }: Deps): Arm {
  const { at, u, v, radius, pivot, bone, high, thick, home } = SIDE[role];
  const g = new THREE.Group();
  g.matrixAutoUpdate = false;
  g.matrix.makeBasis(u, v.clone().negate(), vec(0, 0, 0).crossVectors(u, v.clone().negate())).setPosition(at);
  g.matrixWorldNeedsUpdate = true;
  scene.add(g);
  const brass = warm(0xb08d57, 0.02, 0.3, 0.85);
  const dark = warm(0x6e5230, 0.01, 0.45, 0.8);
  const upright = (m: THREE.Object3D) => {
    m.rotation.x = Math.PI / 2;
    return m;
  };

  // --- two bones and their joints ---
  const bones = [0, 1].map((i) => {
    const b = new THREE.Group();
    const bar = rod(thick * (i ? 0.82 : 1), thick * (i ? 0.82 : 1), bone, brass, bone / 2, 0, 0);
    bar.rotation.z = Math.PI / 2;
    b.add(bar);
    for (const x of [0.024, bone - 0.024]) {
      const collar = rod(thick * 1.35, thick * 1.35, 0.008, dark, x, 0, 0);
      collar.rotation.z = Math.PI / 2;
      b.add(collar);
    }
    b.position.z = high + i * thick * 2.3;
    g.add(b);
    return b;
  });
  const joint = (r: number, tall: number) => {
    const j = new THREE.Group();
    j.add(upright(lathe([[0, 0], [r, 0], [r, tall - 0.002], [r * 0.85, tall], [r * 0.3, tall], [r * 0.24, tall - 0.0012], [0, tall - 0.0012]], brass)));
    g.add(j);
    return j;
  };
  const root = joint(thick * 2.3, high + thick * 2.4);
  root.position.set(pivot[0], pivot[1], 0);
  const elbow = joint(thick * 2, thick * 6);
  elbow.position.z = high - thick * 1.6;

  // --- the end that is held, or ices ---
  const tip = new THREE.Group();
  g.add(tip);
  const cast = shadow(0.03, 0.03, 0.012, 0.5);
  let top: THREE.CanvasTexture | null = null;
  if (role === 'living') {
    const red = warm(0x9c2f22, 0.03, 0.34);
    const oak = oakFrom(room);
    // A plain round board, the size the cake would be, and nothing on it.
    const board = lathe([[radius * 1.14, 0], [radius * 1.16, 0.004], [radius * 1.16, 0.016], [radius * 1.13, 0.02], [radius * 1.05, 0.02], [radius * 1.035, 0.0182], [radius * 1.02, 0.02], [0, 0.02]], oak);
    const uv = board.geometry.getAttribute('uv');
    const p = board.geometry.getAttribute('position');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) * 1.1, p.getZ(i) * 1.1);
    const under = shadow(radius * 2.1, radius * 2.1, 0.03, 0.5);
    under.position.set(0.004, -0.014, 0.0006);
    g.add(upright(board), under);
    // The plate it comes through the wall by.
    g.add(rounded(0.12, 0.05, 0.008, 0.003, brass, pivot[0], pivot[1], 0.004));
    for (const x of [-0.047, 0.047]) g.add(upright(rod(0.0035, 0.0035, 0.004, dark, pivot[0] + x, pivot[1], 0.009)));
    const plate = shadow(0.12, 0.05, 0.01, 0.5);
    plate.position.set(pivot[0] + 0.003, pivot[1] - 0.006, 0.0008);
    g.add(plate);
    tip.add(upright(lathe([[0, 0.028], [0.012, 0.028], [0.013, 0.034], [0.0075, 0.04], [0.0075, high + 0.022], [0.017, high + 0.026], [0.0245, high + 0.036], [0.0265, high + 0.047], [0.0235, high + 0.058], [0.014, high + 0.066], [0, high + 0.0675]], red)));
    tip.add(upright(lathe([[0.0082, high + 0.0225], [0.0135, high + 0.0225], [0.0135, high + 0.0262], [0.0082, high + 0.0262]], brass)));
    cast.position.z = 0.0206;
  } else {
    top = texture(1024, 1024, (c) => {
      c.fillStyle = '#fbf3e2';
      c.fillRect(0, 0, 1024, 1024);
    });
    // Up the wall to a bracket, and along it behind the refrigerator to the other room.
    const wall = pivot[1] + 0.022;
    const run = rod(0.007, 0.007, 0.62, brass, pivot[0] + 0.31, wall, high * 0.6);
    run.rotation.z = Math.PI / 2;
    g.add(run, box(0.05, 0.012, 0.06, brass, pivot[0], wall + 0.012, high * 0.6));
    for (const x of [0.2, 0.42]) {
      const clip = rod(0.0105, 0.0105, 0.014, dark, pivot[0] + x, wall, high * 0.6);
      clip.rotation.z = Math.PI / 2;
      g.add(clip, box(0.01, 0.024, 0.01, dark, pivot[0] + x, wall + 0.012, high * 0.6));
    }
    const steel = warm(0xc9c7c0, 0.01, 0.25, 0.9);
    const cloth = warm(0xe9dfc9, 0.02, 0.9);
    // A narrow nozzle, so that whoever steers can see past it.
    tip.add(upright(lathe([[0.0022, 0.004], [0.0032, 0.004], [0.0085, 0.032], [0.0092, 0.034], [0.0092, 0.04], [0, 0.04]], steel)));
    tip.add(upright(lathe([[0.0085, 0.036], [0.0155, 0.052], [0.02, 0.07], [0.0205, 0.084], [0.016, 0.096], [0.006, 0.104], [0.005, 0.107], [0.009, 0.116], [0, 0.117]], cloth)));
    tip.add(upright(lathe([[0.0075, 0.1015], [0.0085, 0.1035], [0.0085, 0.107], [0.0075, 0.109]], warm(0x9c2f22, 0.03, 0.6))));
    tip.add(upright(lathe([[0.0165, high - 0.003], [0.0205, high - 0.003], [0.0205, high + 0.004], [0.0165, high + 0.004]], brass)));
    cast.position.z = 0.0012;
  }
  tip.add(cast);
  lamplight(g);

  const goal = new THREE.Vector2(0, 0);
  const now = new THREE.Vector2(home[0], home[1]);
  let out = role === 'living';
  /** 0 folded away, 1 following the hand exactly. */
  let ready = out ? 1 : 0;
  let grip = 0;
  let held = false;
  const pose = () => {
    const [dx, dy] = [now.x - pivot[0], now.y - pivot[1]];
    const far = THREE.MathUtils.clamp(Math.hypot(dx, dy), 0.02, bone * 1.995);
    const toward = Math.atan2(dy, dx);
    const bend = Math.acos(far / 2 / bone);
    const first = toward + bend; // the elbow stays on the right
    const ex = pivot[0] + Math.cos(first) * bone;
    const ey = pivot[1] + Math.sin(first) * bone;
    bones[0]!.position.set(pivot[0], pivot[1], bones[0]!.position.z);
    bones[0]!.rotation.z = first;
    bones[1]!.position.set(ex, ey, bones[1]!.position.z);
    bones[1]!.rotation.z = Math.atan2(now.y - ey, now.x - ex);
    elbow.position.setX(ex).setY(ey);
    tip.position.set(now.x, now.y, 0);
    cast.position.x = cast.position.y = 0.004;
  };
  pose();
  return {
    at: at.clone(),
    u: u.clone(),
    v: v.clone(),
    radius,
    top,
    handle: tip,
    set(x, y, by) {
      goal.set(x * radius, -y * radius);
      held = by;
    },
    show(on) {
      out = on;
    },
    update(dt) {
      ready = THREE.MathUtils.damp(ready, out ? 1 : 0, 3, dt);
      if (out && ready > 0.995) ready = 1;
      const k = THREE.MathUtils.smootherstep(ready, 0, 1);
      now.set(THREE.MathUtils.lerp(home[0], goal.x, k), THREE.MathUtils.lerp(home[1], goal.y, k));
      grip = THREE.MathUtils.damp(grip, held ? 1 : 0, 14, dt);
      if (role === 'living') tip.scale.setScalar(1 - 0.06 * grip);
      pose();
    },
  };
}
