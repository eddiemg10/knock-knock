import * as THREE from 'three';
import type { PhotosPuzzle, Role } from '../core/types';
import { CHART, crayonFellow, dish, paper, seesaw } from './ink';
import { chartPage, flat } from './level';
import { box, frame, lit, oakFrom, rod, rounded, shadow, texture, warm, type AddTarget, type Facing, type Spot } from './opening';

/**
 * Things that make the rooms lived in, each a quiet hint at a step to come.
 * Keep it sparse. Nothing here may give an answer, and nothing may look like
 * one of the six shapes the opening puzzle asks the players to count.
 */
interface Deps {
  role: Role;
  scene: THREE.Scene;
  room: THREE.Object3D;
  addTarget: AddTarget;
  addSpot(at: THREE.Vector3, w: number, h: number, facing: Facing, rise?: number): Spot;
  show(page: HTMLCanvasElement): void;
  /** Whose birthday reached how high, and when. Kitchen only. */
  marks: PhotosPuzzle['marks'];
}
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const TURN = { south: 0, north: Math.PI, west: -Math.PI / 2, east: Math.PI / 2 } as const;

export function decorate({ role, scene, room, addTarget, addSpot, show, marks }: Deps) {
  const oak = oakFrom(room);
  const brass = warm(0xb08d57, 0.08, 0.32, 0.85);
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d1c1a, roughness: 0.6 });
  const twine = warm(0x8a7350, 0.06, 0.95);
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
    addTarget(at, [x + 0.012, h + 0.012, z + (z === 0.05 ? 0 : 0.012)], name, () => show(map.image as HTMLCanvasElement));
    addSpot(at, w * 1.25, h * 1.2, facing);
    return group;
  };

  if (role === 'kitchen') {
    hang(chartPage(marks), 0.25, CHART.height, vec(2.374, CHART.foot + CHART.height / 2, -1.078), 'west', 'Look at the chart', { depth: 0.016, glow: 0.12 });

    // A line for seven pages, with its pegs still on it.
    const from = vec(0.82, 1.82, 1.96);
    const to = vec(2.14, 1.82, 1.96);
    const along = (t: number) => from.clone().lerp(to, t).add(vec(0, -0.2 * t * (1 - t), 0));
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => along(i / 8))), 32, 0.0024, 6), twine));
    for (const end of [from, to]) {
      const nail = rod(0.006, 0.006, 0.03, brass, end.x, end.y, end.z + 0.02);
      nail.rotation.x = Math.PI / 2;
      scene.add(nail);
    }
    const peg = warm(0xc79c66, 0.1, 0.8);
    for (let i = 0; i < 7; i++) {
      const at = along((i + 0.7) / 7.4);
      const g = new THREE.Group();
      g.position.copy(at);
      g.rotation.z = Math.sin(i * 2.3) * 0.12;
      g.add(rounded(0.011, 0.062, 0.008, 0.002, peg, 0, -0.012, -0.006), rounded(0.011, 0.062, 0.008, 0.002, peg, 0, -0.012, 0.006), box(0.014, 0.004, 0.021, brass, 0, -0.004, 0));
      const cast = shadow(0.012, 0.06, 0.01, 0.4);
      cast.rotation.y = Math.PI;
      cast.position.set(0, -0.03, 0.037);
      g.add(cast);
      scene.add(g);
    }

    const dishes = texture(640, 480, (c) => {
      paper(c, 640, 480, '#efe6d0');
      dish(c, 0, 170, 230, 210);
      dish(c, 1, 450, 220, 220);
      dish(c, 2, 310, 440, 190);
    });
    hang(dishes, 0.2, 0.15, vec(1.985, 1.44, -1.292), 'south', 'Look at the drawing', { tilt: -0.04, pin: true });

    // A stand with nothing on it, and two plates.
    const stand = new THREE.Group();
    stand.position.set(1.535, 0.902, -1.79);
    stand.scale.setScalar(0.86);
    const lathe = (points: [number, number][], m: THREE.Material) => new THREE.Mesh(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 56), m);
    stand.add(lathe([[0, 0], [0.062, 0], [0.066, 0.005], [0.03, 0.016], [0.015, 0.04], [0.018, 0.078], [0.05, 0.088], [0.142, 0.09], [0.15, 0.1], [0.147, 0.104], [0.138, 0.097], [0, 0.096]], china));
    const glass = new THREE.MeshStandardMaterial({ color: 0xdfe8f0, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false });
    glass.envMapIntensity = 3;
    const dome = lathe([[0.126, 0.099], [0.128, 0.16], [0.118, 0.205], [0.088, 0.24], [0.045, 0.257], [0, 0.261]], glass);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.127, 0.0022, 8, 64), new THREE.MeshStandardMaterial({ color: 0xdfe8f0, roughness: 0.05, transparent: true, opacity: 0.4 }));
    stand.add(dome, flat(lip, 0, 0.1, 0));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.013, 24, 16), brass);
    knob.position.y = 0.272;
    stand.add(knob, flat(shadow(0.1, 0.1, 0.02, 0.6), 0, 0.001, 0));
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

  // Tonight's programmes, folded shut, on the desk.
  const guide = texture(360, 480, (c) => {
    paper(c, 360, 480, '#e4d8bb');
    c.fillStyle = '#8f4128';
    c.fillRect(0, 0, 360, 104);
    c.fillStyle = '#f1e7cf';
    c.textAlign = 'center';
    c.font = '700 60px Georgia, serif';
    c.fillText('Wireless', 180, 72);
    c.fillStyle = '#3a2c22';
    c.font = `italic 36px Georgia, serif`;
    c.fillText('This evening', 180, 170);
    c.strokeStyle = '#3a2c22';
    c.lineWidth = 5;
    c.strokeRect(100, 220, 160, 110);
    c.beginPath();
    c.arc(150, 275, 32, 0, 7);
    c.moveTo(230, 220);
    c.lineTo(276, 170);
    c.stroke();
    c.fillStyle = 'rgba(58,44,34,.4)';
    for (let i = 0; i < 4; i++) c.fillRect(70, 376 + i * 22, i === 3 ? 120 : 220, 7);
  });
  const folded = box(0.105, 0.14, 0.005, [china, china, china, china, lit(guide, 0.14), china]);
  scene.add(flat(folded, 1.26, 0.7535, 2.22, Math.PI - 0.22), flat(shadow(0.1, 0.135, 0.008, 0.5), 1.258, 0.7512, 2.217, Math.PI - 0.22));

  hang(
    texture(640, 520, (c) => {
      paper(c, 640, 520);
      seesaw(c, 320, 480, 460);
    }),
    0.26, 0.211, vec(1.3, 1.36, 2.496), 'north', 'Look at the sketch',
  ).add(new THREE.Mesh(frame(0.3, 0.251, 0.02, 0.014, 0.004), oak));

  hang(
    texture(480, 600, (c) => {
      paper(c, 480, 600, '#f3ecd9', 0.1);
      crayonFellow(c, 240, 520, 420);
    }),
    0.17, 0.2125, vec(2.05, 1.16, 2.496), 'north', 'Look at the drawing', { tilt: 0.05, pin: true },
  );

  // Granny's apron on the rail: whatever she mixed, she wore.
  const stains = texture(512, 768, (c) => {
    c.fillStyle = '#d8ccb2';
    c.fillRect(0, 0, 512, 768);
    for (let i = 0; i < 128; i++) {
      c.fillStyle = `rgba(120,95,60,${0.03 + (i % 3) * 0.02})`;
      c.fillRect(i * 4, 0, 2, 768);
      c.fillRect(0, i * 6, 512, 2);
    }
    const blot = (x: number, y: number, r: number, colour: string) => {
      c.fillStyle = colour;
      c.beginPath();
      for (let k = 0; k <= 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const d = r * (1 + 0.16 * Math.sin(a * 3 + x) + 0.1 * Math.sin(a * 5 + y));
        c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
      }
      c.fill();
    };
    blot(190, 330, 44, 'rgba(92,52,24,.6)');
    blot(330, 420, 58, 'rgba(150,40,46,.42)');
    blot(230, 540, 36, 'rgba(214,160,40,.5)');
    blot(300, 380, 18, 'rgba(92,52,24,.5)');
    blot(380, 590, 26, 'rgba(92,52,24,.45)');
  });
  const apronShape = new THREE.PlaneGeometry(0.42, 0.72, 32, 24);
  const p = apronShape.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / 0.21;
    const v = Math.max(0, 0.5 - p.getY(i) / 0.72);
    // Gathered at the peg, full at the hem.
    const wide = v < 0.3 ? 0.1 + 0.36 * (v / 0.3) ** 1.2 : 0.46 + 0.26 * ((v - 0.3) / 0.7) ** 0.6;
    p.setX(i, u * 0.21 * wide);
    p.setZ(i, 0.022 + 0.02 * Math.sin(u * 7 + v) * Math.min(1, v * 2) + 0.014 * (1 - u * u));
    p.setY(i, 0.36 - v * 0.72 - 0.016 * u * u * v);
  }
  apronShape.computeVertexNormals();
  const linen = lit(stains, 0.1, 0.95);
  linen.side = THREE.DoubleSide;
  const apron = new THREE.Group();
  apron.position.set(-0.3, 1.245, 2.478);
  apron.rotation.y = Math.PI;
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.0035, 8, 24), warm(0xd8ccb2, 0.1, 0.95));
  loop.scale.y = 1.4;
  loop.position.set(0, 0.367, 0.035);
  const apronCast = shadow(0.24, 0.6, 0.03, 0.45);
  apronCast.position.set(0.02, -0.06, 0.001);
  apron.add(new THREE.Mesh(apronShape, linen), loop, apronCast);
  scene.add(apron);
  addSpot(vec(-0.3, 1.2, 2.44), 0.4, 0.8, 'north');
}
