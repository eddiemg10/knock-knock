import * as THREE from 'three';
import type { Role } from '../core/types';

/** What art/forest.py rendered: half a turn wide, and this many degrees below and above the horizon. */
const BELOW = 38;
const ABOVE = 46;
const FAR = 9;
/** Where each room's window sits on its west wall, at eye height. */
const WINDOW: Record<Role, [number, number, number]> = { kitchen: [-2.45, 1.7, -0.9], living: [-3.05, 1.7, 0.05] };

/** The forest beyond the window, on the inside of a large half globe so it hardly stretches as you walk. */
export function makeOutside(role: Role, forest: THREE.Texture): THREE.Group {
  forest.colorSpace = THREE.SRGBColorSpace;
  forest.anisotropy = 8;
  const columns = 64;
  const rows = 24;
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let r = 0; r <= rows; r++)
    for (let c = 0; c <= columns; c++) {
      const across = c / columns;
      const up = r / rows;
      const lon = (across - 0.5) * Math.PI;
      const lat = THREE.MathUtils.degToRad(up * (ABOVE + BELOW) - BELOW);
      position.push(-Math.cos(lat) * Math.cos(lon) * FAR, Math.sin(lat) * FAR, -Math.cos(lat) * Math.sin(lon) * FAR);
      uv.push(across, up);
      if (r < rows && c < columns) {
        const i = r * (columns + 1) + c;
        index.push(i, i + 1, i + columns + 2, i, i + columns + 2, i + columns + 1);
      }
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  const view = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: forest, side: THREE.DoubleSide }));
  view.position.set(...WINDOW[role]);
  const group = new THREE.Group();
  group.add(view);
  return group;
}

/** Height of the kitchen window opening, and of the ceiling. */
const HEAD = 2.12;
const CEILING = 2.6;

/**
 * The bright sides of the kitchen window opening were built up to the ceiling, inside the wall.
 * Seen edge-on they leak through as a pale hairline, so cut them off at the top of the window.
 */
export function trimWindowSides(room: THREE.Object3D) {
  const v = new THREE.Vector3();
  room.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const { position, normal, uv, uv1 } = o.geometry.attributes as Record<string, THREE.BufferAttribute>;
    if (!position || !normal || !uv || !uv1) return;
    const inverse = o.matrixWorld.clone().invert();
    const sides: { i: number; at: THREE.Vector3 }[] = [];
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld);
      const onSide = Math.abs(v.z + 0.25) < 0.002 || Math.abs(v.z + 1.55) < 0.002;
      if (onSide && v.x < -2.39 && Math.abs(normal.getZ(i)) > 0.9 && (v.y < 0.01 || v.y > CEILING - 0.01)) sides.push({ i, at: v.clone() });
    }
    for (const top of sides.filter((s) => s.at.y > 1)) {
      const foot = sides.find((s) => s.at.y < 1 && Math.abs(s.at.x - top.at.x) < 0.002 && Math.abs(s.at.z - top.at.z) < 0.002);
      if (!foot) continue;
      const t = HEAD / CEILING;
      for (const map of [uv, uv1])
        map.setXY(top.i, THREE.MathUtils.lerp(map.getX(foot.i), map.getX(top.i), t), THREE.MathUtils.lerp(map.getY(foot.i), map.getY(top.i), t));
      v.copy(top.at).setY(HEAD).applyMatrix4(inverse);
      position.setXYZ(top.i, v.x, v.y, v.z);
    }
  });
}
