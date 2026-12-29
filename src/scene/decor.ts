import * as THREE from 'three';
import type { Role } from '../core/types';
import { crayonFellow, dish, paper, seesaw } from './ink';
import { chartPage, flat } from './level';
import { box, frame, lit, oakFrom, planed, rod, rounded, shadow, texture, warm, type AddTarget, type Facing, type Spot } from './opening';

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
  /** Keep the player from walking through: west, north, east, south. */
  block(rect: [number, number, number, number]): void;
}
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const TURN = { south: 0, north: Math.PI, west: -Math.PI / 2, east: Math.PI / 2 } as const;

export function decorate({ role, scene, room, addTarget, addSpot, show, block }: Deps) {
  const oak = oakFrom(room);
  const brass = warm(0xb08d57, 0.08, 0.32, 0.85);
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d1c1a, roughness: 0.6 });
  const green = warm(0x2f4238, 0.18, 0.4);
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
    hang(chartPage(), 0.21, 1.493, vec(2.374, 0.86, -1.075), 'west', 'Look at the chart', { depth: 0.016, glow: 0.12 });

    // Hooks for cups of every size, and no cups.
    const rail = new THREE.Group();
    rail.position.set(1.12, 1.47, -1.955);
    const bar = rod(0.0055, 0.0055, 0.78, brass);
    bar.rotation.z = Math.PI / 2;
    rail.add(bar);
    for (const x of [-0.36, 0.36]) {
      const arm = rod(0.0045, 0.0045, 0.045, brass, x, 0, -0.022);
      arm.rotation.x = Math.PI / 2;
      const foot = rod(0.013, 0.013, 0.005, brass, x, 0, -0.042);
      foot.rotation.x = Math.PI / 2;
      rail.add(arm, foot);
    }
    [0.02, 0.013, 0.026, 0.016].forEach((r, i) => {
      const hook = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0026, 8, 24, Math.PI * 1.35), brass);
      hook.rotation.z = Math.PI * 0.95;
      hook.position.set(-0.24 + i * 0.16, -0.036 - r, 0);
      rail.add(hook, rod(0.0026, 0.0026, 0.04, brass, -0.24 + i * 0.16 - r * 0.98, -0.02 - r * 0.5, 0));
    });
    const railCast = shadow(0.76, 0.012, 0.012, 0.35);
    railCast.position.set(0.01, -0.03, -0.0435);
    rail.add(railCast);
    scene.add(rail);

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
    stand.position.set(1.4, 0.902, -1.6);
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
      plate.position.set(-0.26, y, 0.13);
      stand.add(plate);
    }
    stand.add(flat(shadow(0.12, 0.12, 0.018, 0.55), -0.258, 0.001, 0.132));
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

  // --- living room: a small desk, still locked ---
  const desk = new THREE.Group();
  desk.position.set(1.12, 0, 2.27);
  desk.rotation.y = Math.PI;
  desk.add(planed(rounded(0.94, 0.026, 0.44, 0.005, oak, 0, 0.737, 0)), rounded(0.86, 0.11, 0.38, 0.004, green, 0, 0.669, 0), rounded(0.46, 0.082, 0.012, 0.004, warm(0x3a5145, 0.2, 0.4), 0, 0.668, 0.192));
  for (const x of [-0.4, 0.4])
    for (const z of [-0.165, 0.165]) {
      const leg = rod(0.017, 0.0105, 0.61, green, x, 0.31, z);
      const shoe = rod(0.0115, 0.0105, 0.045, brass, x, 0.0225, z);
      desk.add(leg, shoe);
    }
  const rose = new THREE.Group();
  rose.position.set(0, 0.668, 0.199);
  for (let i = 0; i < 5; i++) {
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.0115, 20, 14), brass);
    const a = (i / 5) * Math.PI * 2 + 0.3;
    petal.scale.z = 0.3;
    petal.position.set(Math.cos(a) * 0.0125, Math.sin(a) * 0.0125, 0);
    rose.add(petal);
  }
  const middle = new THREE.Mesh(new THREE.CylinderGeometry(0.0078, 0.0085, 0.007, 28), brass);
  middle.rotation.x = Math.PI / 2;
  rose.add(middle, box(0.0026, 0.0085, 0.0084, dark, 0, -0.001, 0));
  desk.add(rose, flat(shadow(0.84, 0.36, 0.07, 0.55), 0, 0.002, 0));
  const behind = shadow(0.86, 0.12, 0.05, 0.35);
  behind.position.set(0, 0.62, -0.2285);
  desk.add(behind);
  scene.add(desk);
  block([0.65, 2.05, 1.59, 2.5]);
  addSpot(vec(1.12, 0.668, 2.07), 0.5, 0.2, 'north', 0.12);

  // The wireless, and what is on it tonight, folded shut.
  const set = new THREE.Group();
  set.position.set(0.22, 0.75, -0.05);
  set.rotation.y = 0.16;
  const cloth = texture(256, 256, (c) => {
    c.fillStyle = '#b79c6c';
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 64; i++) {
      c.fillStyle = i % 2 ? 'rgba(70,45,20,.35)' : 'rgba(240,220,170,.18)';
      c.fillRect(i * 4, 0, 2, 256);
      c.fillRect(0, i * 4, 256, 2);
    }
  });
  const dial = texture(320, 90, (c) => {
    c.fillStyle = '#e9d3a0';
    c.fillRect(0, 0, 320, 90);
    c.fillStyle = '#3a2c22';
    for (let i = 0; i <= 28; i++) c.fillRect(20 + i * 10, 24, 2, i % 4 ? 16 : 30);
    c.fillStyle = '#a8321f';
    c.fillRect(196, 8, 4, 72);
  });
  const speaker = new THREE.Mesh(new THREE.CircleGeometry(0.066, 48), lit(cloth, 0.1, 0.95));
  speaker.position.set(-0.066, 0.099, 0.0628);
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.067, 0.0032, 10, 56), brass);
  hoop.position.copy(speaker.position);
  const window = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.028), lit(dial, 0.35, 0.5));
  window.position.set(0.072, 0.135, 0.0628);
  const windowRim = new THREE.Mesh(frame(0.106, 0.034, 0.003, 0.003, 0.003), brass);
  windowRim.position.set(0.072, 0.135, 0.062);
  set.add(planed(rounded(0.3, 0.19, 0.125, 0.016, oak, 0, 0.099, 0)), speaker, hoop, window, windowRim);
  for (const x of [0.045, 0.1]) {
    const turn = rod(0.0125, 0.014, 0.016, brass, x, 0.066, 0.069);
    turn.rotation.x = Math.PI / 2;
    set.add(turn);
  }
  desk.add(set);
  const setCast = flat(shadow(0.29, 0.12, 0.018, 0.6), 0.223, 0.7512, -0.045, 0.16);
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
  desk.add(setCast, flat(folded, -0.14, 0.7535, 0.05, -0.22), flat(shadow(0.1, 0.135, 0.008, 0.5), -0.138, 0.7512, 0.053, -0.22));

  hang(
    texture(640, 520, (c) => {
      paper(c, 640, 520);
      seesaw(c, 320, 480, 460);
    }),
    0.26, 0.211, vec(1.12, 1.42, 2.496), 'north', 'Look at the sketch',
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
