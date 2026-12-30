import * as THREE from 'three';
import { roseHead } from './ink';
import { flat } from './level';
import { lit, shadow, texture, warm } from './opening';

/** Granny's rose cup, broken: what is left of it on a saucer, with its pieces. */
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Granny's rose cup: the front of the rim gone in a jagged bite, the handle off. */
function roseCup(from = 0, sweep = Math.PI * 2, low = 0, high = (_: number) => 1) {
  const P = [[0.021, 0], [0.024, 0.004], [0.034, 0.02], [0.041, 0.045], [0.044, 0.07]] as const;
  const on = (t: number, k: 0 | 1) => {
    const x = Math.min(3.999, t * 4);
    const i = Math.floor(x);
    return P[i]![k] + (P[i + 1]![k] - P[i]![k]) * (x - i);
  };
  const N = 120;
  const R = 16;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= N; j++) {
    const u = j / N;
    const a = from + u * sweep;
    for (let i = 0; i <= R; i++) {
      const t = low + (high(u) - low) * (i / R);
      pos.push(Math.sin(a) * on(t, 0), on(t, 1), Math.cos(a) * on(t, 0));
      uv.push(a / (Math.PI * 2) + 0.5, on(t, 1) / 0.07);
      if (j && i) idx.push((j - 1) * (R + 1) + i - 1, j * (R + 1) + i - 1, j * (R + 1) + i, (j - 1) * (R + 1) + i - 1, j * (R + 1) + i, (j - 1) * (R + 1) + i);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // A splinter that ends in a point has a corner with no direction, which would spread as black over the whole picture.
  const normal = g.getAttribute('normal');
  for (let i = 0; i < normal.count; i++) if (Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) < 0.5) normal.setXYZ(i, 0, 1, 0);
  const map = texture(1024, 256, (c) => {
    c.fillStyle = '#f6f0e4';
    c.fillRect(0, 0, 1024, 256);
    c.fillStyle = '#b98a4a';
    c.fillRect(0, 0, 1024, 9);
    for (let i = 0; i < 4; i++) {
      const x = 90 + i * 256 + 256 * 0.86;
      c.save();
      c.translate(x % 1024, 146);
      c.scale(0.72, 1);
      c.fillStyle = '#5d7a58';
      for (const d of [-1, 1]) {
        c.beginPath();
        c.ellipse(d * 66, 34, 34, 14, d * 0.5, 0, 7);
        c.fill();
      }
      roseHead(c, 0, 0, 58, '#a8323a');
      c.restore();
    }
  });
  map.wrapS = THREE.RepeatWrapping;
  const m = lit(map, 0.05, 0.3);
  // Plain and in shade on the inside, with the raw clay showing along the break.
  const inner = warm(0xa8987c, 0.03, 0.5);
  inner.side = THREE.BackSide;
  const cup = new THREE.Group();
  cup.add(new THREE.Mesh(g, m), new THREE.Mesh(g, inner));
  const edge: THREE.Vector3[] = [];
  for (let j = 0; j <= N; j++) {
    const o = j * (R + 1) + R;
    if (high(j / N) < 0.995 || (j && high((j - 1) / N) < 0.995)) edge.push(vec(pos[o * 3]!, pos[o * 3 + 1]!, pos[o * 3 + 2]!));
  }
  if (edge.length > 2) {
    const line = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 1; i < edge.length; i++) line.add(new THREE.LineCurve3(edge[i - 1]!, edge[i]!));
    cup.add(new THREE.Mesh(new THREE.TubeGeometry(line, edge.length * 2, 0.0011, 6), warm(0x8a5a3a, 0.04, 0.9)));
  }
  return cup;
}
const zig = (u: number, teeth: readonly number[]) => {
  const x = Math.min(0.9999, Math.max(0, u)) * (teeth.length - 1);
  const i = Math.floor(x);
  return teeth[i]! + (teeth[i + 1]! - teeth[i]!) * (x - i);
};
function brokenRose() {
  const g = new THREE.Group();
  const half = 0.36; // of the way round
  g.add(roseCup(-0.55, Math.PI * 2, 0, (u) => (u < half ? zig(u / half, [1, 0.5, 0.68, 0.34, 0.52, 0.28, 0.6, 0.5, 1]) : 1)));
  const floor = new THREE.Mesh(new THREE.CircleGeometry(0.024, 32), warm(0xe9dfcc, 0.05, 0.4));
  g.add(flat(floor, 0, 0.004, 0));
  return g;
}

export function roseSaucer() {
  const g = new THREE.Group();
  const china = warm(0xf3ece0, 0.05, 0.3);
  const shard = (a: number, w: number, x: number, z: number, turn: number, teeth: readonly number[]) => {
    const m = roseCup(a, w, 0.5, (u) => zig(u, teeth));
    m.position.set(0, -0.056, -0.04);
    const holder = new THREE.Group();
    holder.add(m);
    holder.rotation.set(-1.35, 0, turn);
    const outer = new THREE.Group();
    outer.position.set(x, 0.021, z);
    outer.add(holder);
    g.add(outer);
  };
  shard(-0.5, 1, -0.066, 0.04, 0.5, [0.5, 0.95, 1, 0.8, 0.5]);
  shard(-0.32, 0.64, 0.024, 0.068, -0.9, [0.5, 1, 0.9, 0.5]);
  const ear = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.0042, 10, 28, Math.PI * 1.15), china);
  ear.rotation.x = Math.PI / 2;
  ear.position.set(0.072, 0.018, 0.026);
  const profile = ([[0, 0.006], [0.05, 0.006], [0.055, 0], [0.06, 0.004], [0.108, 0.013], [0.107, 0.016], [0.055, 0.009], [0, 0.009]] as const).map(([x, y]) => new THREE.Vector2(x, y));
  const plate = new THREE.Mesh(new THREE.LatheGeometry(profile, 56), warm(0xefe8da, 0.05, 0.3));
  const rose = brokenRose();
  rose.position.y = 0.009;
  rose.rotation.y = 0.1;
  g.add(ear, plate, rose, flat(shadow(0.17, 0.17, 0.02, 0.5), 0, 0.001, 0));
  return g;
}
