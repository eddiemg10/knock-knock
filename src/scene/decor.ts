import * as THREE from 'three';
import type { OvenPuzzle, PhotosPuzzle, Role } from '../core/types';
import { CHART, paper } from './ink';
import { chartPage, flat } from './level';
import { dishesPage } from './oven';
import { box, lit, shadow, texture, warm, type AddTarget, type Facing, type Reads, type Spot } from './opening';

/**
 * Things that make the rooms lived in, each a quiet hint at a step to come.
 * Keep it sparse. Nothing here may give an answer, and nothing may look like
 * one of the six shapes the opening puzzle asks the players to count.
 */
interface Deps {
  role: Role;
  oven: OvenPuzzle;
  scene: THREE.Scene;
  room: THREE.Object3D;
  addTarget: AddTarget;
  addSpot(at: THREE.Vector3, w: number, h: number, facing: Facing, rise?: number): Spot;
  reads: Reads;
  /** Whose birthday reached how high, and when. Kitchen only. */
  marks: PhotosPuzzle['marks'];
}
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const TURN = { south: 0, north: Math.PI, west: -Math.PI / 2, east: Math.PI / 2 } as const;

export function decorate({ role, oven, scene, addTarget, addSpot, reads, marks }: Deps) {
  let leaves = 0;
  const brass = warm(0xb08d57, 0.08, 0.32, 0.85);
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d1c1a, roughness: 0.6 });
  const china = warm(0xe9e2d2, role === 'kitchen' ? 0.035 : 0.12, 0.3);

  /** A sheet or board flat on a wall, with its shadow. Clicking it holds it up. */
  const hang = (map: THREE.CanvasTexture, w: number, h: number, at: THREE.Vector3, facing: keyof typeof TURN, name: string, more: { glow?: number; tilt?: number; pin?: boolean; depth?: number } = {}) => {
    const group = new THREE.Group();
    group.position.copy(at);
    group.rotation.set(0, TURN[facing], more.tilt ?? 0);
    const depth = more.depth ?? 0.0012;
    const edge = warm(0xd9c8a4, 0.1, 0.9);
    const cast = shadow(w, h, 0.012, 0.5);
    cast.position.set(0.004, -0.008, 0.0006);
    group.add(cast, box(w, h, depth, [edge, edge, edge, edge, lit(map, more.glow ?? 0.14), edge], 0, 0, 0.003 + depth / 2));
    if (more.pin) {
      const pin = new THREE.Mesh(new THREE.SphereGeometry(0.007, 16, 12), brass);
      pin.position.set(0, h / 2 - 0.014, 0.006 + depth);
      group.add(pin);
    }
    scene.add(group);
    const [x, z] = facing === 'south' || facing === 'north' ? [w, 0.05] : [0.05, w];
    addTarget(at, [x + 0.012, h + 0.012, z + (z === 0.05 ? 0 : 0.012)], name, reads(`decor${leaves++}`, map));
    addSpot(at, w * 1.25, h * 1.2, facing);
    return group;
  };

  if (role === 'kitchen') {
    hang(chartPage(marks), 0.25, CHART.height, vec(2.374, CHART.foot + CHART.height / 2, -1.078), 'west', 'Look at the chart', { depth: 0.016, glow: 0.12 });

    hang(dishesPage(oven), 0.2, 0.25, vec(1.9, 1.44, -1.292), 'south', 'Look at the drawing', { tilt: -0.04, pin: true });

    // A stand with nothing on it, and two plates.
    const stand = new THREE.Group();
    stand.name = 'cakestand'; // ending.ts puts the cake on it
    const cover = new THREE.Group();
    cover.name = 'cakedome';
    stand.add(cover);
    stand.position.set(1.535, 0.902, -1.79);
    stand.scale.setScalar(0.86);
    const lathe = (points: [number, number][], m: THREE.Material) => new THREE.Mesh(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 56), m);
    stand.add(lathe([[0, 0], [0.062, 0], [0.066, 0.005], [0.03, 0.016], [0.015, 0.04], [0.018, 0.078], [0.05, 0.088], [0.142, 0.09], [0.15, 0.1], [0.147, 0.104], [0.138, 0.097], [0, 0.096]], china));
    const glass = new THREE.MeshStandardMaterial({ color: 0xdfe8f0, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false });
    glass.envMapIntensity = 3;
    const dome = lathe([[0.126, 0.099], [0.128, 0.16], [0.118, 0.205], [0.088, 0.24], [0.045, 0.257], [0, 0.261]], glass);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.127, 0.0022, 8, 64), new THREE.MeshStandardMaterial({ color: 0xdfe8f0, roughness: 0.05, transparent: true, opacity: 0.4 }));
    cover.add(dome, flat(lip, 0, 0.1, 0));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.013, 24, 16), brass);
    knob.position.y = 0.272;
    cover.add(knob);
    stand.add(flat(shadow(0.1, 0.1, 0.02, 0.6), 0, 0.001, 0));
    for (const y of [0, 0.011]) {
      const plate = lathe([[0, 0.004], [0.048, 0.004], [0.052, 0], [0.056, 0.005], [0.084, 0.014], [0.082, 0.017], [0.054, 0.009], [0, 0.008]], china);
      plate.position.set(-0.235, y, 0.0);
      stand.add(plate);
    }
    stand.add(flat(shadow(0.12, 0.12, 0.018, 0.55), -0.233, 0.001, 0.002));
    scene.add(stand);

    // An earlier try at the same trick: paper, browned by heat.
    const scorched = texture(300, 220, (c) => {
      paper(c, 300, 220, '#e6d3a8', 0.4);
      const g = c.createRadialGradient(160, 110, 6, 160, 110, 105);
      g.addColorStop(0, 'rgba(74,38,12,.9)');
      g.addColorStop(0.45, 'rgba(120,68,24,.6)');
      g.addColorStop(1, 'rgba(150,95,40,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 300, 220);
    });
    const trivet = new THREE.Group();
    trivet.position.set(0.63, 0.902, -1.5);
    trivet.rotation.y = -0.2;
    for (const r of [0.082, 0.05]) trivet.add(flat(new THREE.Mesh(new THREE.TorusGeometry(r, 0.0042, 8, 48), dark), 0, 0.011, 0));
    for (let i = 0; i < 3; i++) {
      const bar2 = box(0.16, 0.005, 0.006, dark, 0, 0.011, 0);
      bar2.rotation.y = (i * Math.PI) / 3;
      trivet.add(bar2);
    }
    trivet.add(flat(new THREE.Mesh(new THREE.PlaneGeometry(0.105, 0.077), lit(scorched, 0.18)), 0.004, 0.017, 0.004, 0.25), flat(shadow(0.13, 0.13, 0.014, 0.5), 0.003, 0.001, 0.004));
    scene.add(trivet);
    return;
  }
}
