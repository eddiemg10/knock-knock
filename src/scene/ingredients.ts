import * as THREE from 'three';
import { flat } from './level';
import { lit, rounded, shadow, texture, warm } from './opening';

/** What else goes into the cake, in what it is always kept in. Flour, sugar and milk are in cupboard.ts. */
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const TOP = 0.902;
const lathe = (points: [number, number][], m: THREE.Material) => new THREE.Mesh(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 56), m);

/** Four groups on the worktop, each named `ingredient-…` so the mixing puzzle can find it. */
export function ingredients() {
  const all = new THREE.Group();
  const stand = (name: string, x: number, z: number, size: number, ...parts: THREE.Object3D[]) => {
    const g = new THREE.Group();
    g.name = `ingredient-${name}`;
    g.position.set(x, TOP, z);
    g.add(...parts, flat(shadow(size, size, 0.02, 0.6), 0.004, 0.001, 0.006));
    all.add(g);
    return g;
  };
  const cream = warm(0xe9e0cd, 0.012, 0.3);
  const bowl = (r: number, m: THREE.Material) =>
    lathe([[0, 0.004], [r * 0.5, 0.004], [r * 0.55, 0], [r * 0.6, 0.006], [r * 0.9, r * 0.5], [r, r * 0.85], [r * 0.96, r * 0.87], [r * 0.84, r * 0.5], [r * 0.5, 0.012], [0, 0.011]], m);

  const eggs = stand('eggs', 1.24, -1.44, 0.12, bowl(0.074, warm(0x8b9a86, 0.012, 0.35)));
  const shells = [0xe0b890, 0xf0e2cc, 0xc99a70].map((c) => warm(c, 0.012, 0.6));
  ([[-0.024, 0.045, 0.016, 0.4], [0.026, 0.046, 0.012, 1.7], [0, 0.047, -0.028, 2.6], [0.002, 0.07, 0.002, 0.9]] as const).forEach(([x, y, z, turn], i) => {
    const egg = new THREE.Mesh(new THREE.SphereGeometry(0.0215, 28, 20), shells[i % 3]!);
    egg.scale.x = 1.28;
    egg.rotation.y = turn;
    egg.position.set(x, y, z);
    eggs.add(egg);
  });

  const fruit = stand('raspberries', 1.07, -1.4, 0.1, bowl(0.06, cream));
  const berry = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.0105, 1), warm(0xa81f3d, 0.02, 0.5), 22);
  for (let i = 0; i < berry.count; i++) {
    const a = i * 2.4;
    const low = i < 14;
    const r = 0.042 * Math.sqrt(((i % 14) + 0.5) / 14);
    berry.setMatrixAt(i, new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(a, i, 0)).setPosition(vec(Math.cos(a) * r, low ? 0.043 : 0.057, Math.sin(a) * r * (low ? 1 : 0.7))));
  }
  fruit.add(berry);

  const print = texture(600, 260, (c) => {
    c.fillStyle = '#6b3b28';
    c.fillRect(0, 0, 600, 260);
    c.fillStyle = '#e8d3a4';
    c.fillRect(0, 34, 600, 5);
    c.fillRect(0, 222, 600, 5);
    c.font = '600 92px Georgia, serif';
    c.textAlign = 'center';
    c.fillText('Cocoa', 300, 160);
  });
  const tin = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.043, 0.118, 48, 1, true, -Math.PI, Math.PI * 2), lit(print, 0.015, 0.4));
  tin.position.y = 0.06;
  stand('cocoa', 1.235, -1.83, 0.09, tin, lathe([[0.0435, 0.112], [0.045, 0.112], [0.045, 0.13], [0.03, 0.134], [0, 0.134]], warm(0xa07a45, 0.008, 0.36, 0.7)));

  stand('butter', 1.47, -1.43, 0.15, rounded(0.155, 0.008, 0.1, 0.004, cream, 0, 0.006, 0), rounded(0.1, 0.045, 0.058, 0.005, warm(0xf0d77f, 0.015, 0.5), 0, 0.034, 0)).rotation.y = -0.12;
  return all;
}
