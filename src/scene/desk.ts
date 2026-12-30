import * as THREE from 'three';
import type { GameState, Intent } from '../core/types';
import type { CabinAudio } from './audio';
import { paper, scalesPage } from './ink';
import { flat } from './level';
import { birthdayPhoto } from './pictures';
import { box, frame, lit, oakFrom, planed, rod, rounded, shadow, texture, warm, type AddTarget, type Facing, type Reads, type Spot } from './opening';

/** The living room's writing desk, with granny's scales in its drawer, and the birthday photos over it. */
interface Deps {
  scene: THREE.Scene;
  room: THREE.Object3D;
  audio: CabinAudio;
  addTarget: AddTarget;
  addSpot(at: THREE.Vector3, w: number, h: number, facing: Facing, rise?: number): Spot;
  onIntent(intent: Intent): void;
  reads: Reads;
  hasKey(): boolean;
  block(rect: [number, number, number, number]): void;
}
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const AT = vec(1.12, 0, 2.27);
/** The row over the desk: six years, and room for one more. */
const ROW = { x: 1.12, y: 1.86, z: 2.496, step: 0.186 };
/** The seventh of them, where the ending starts. */
export const LAST_PHOTO = [ROW.x - 3 * ROW.step, ROW.y + Math.sin(6 * 2.4) * 0.004, ROW.z - 0.007] as const;

export function createDesk({ scene, room, audio, addTarget, addSpot, onIntent, reads, hasKey, block }: Deps, first: GameState) {
  const oak = oakFrom(room);
  const brass = warm(0xb08d57, 0.08, 0.32, 0.85);
  const green = warm(0x2f4238, 0.18, 0.4);
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d1c1a, roughness: 0.6 });
  const live = (hit: THREE.Object3D, on: boolean) => hit.layers.set(on ? 0 : 1);
  let state = first;

  const desk = new THREE.Group();
  desk.position.copy(AT);
  desk.rotation.y = Math.PI;
  desk.add(
    planed(rounded(0.94, 0.026, 0.44, 0.005, oak, 0, 0.737, 0)),
    rounded(0.19, 0.11, 0.38, 0.004, green, -0.335, 0.669, 0),
    rounded(0.19, 0.11, 0.38, 0.004, green, 0.335, 0.669, 0),
    box(0.5, 0.012, 0.36, green, 0, 0.62, 0),
    box(0.5, 0.11, 0.012, green, 0, 0.669, -0.184),
    box(0.5, 0.012, 0.36, green, 0, 0.718, 0),
  );
  for (const x of [-0.4, 0.4]) for (const z of [-0.165, 0.165]) desk.add(rod(0.017, 0.0105, 0.61, green, x, 0.31, z), rod(0.0115, 0.0105, 0.045, brass, x, 0.0225, z));
  const behind = shadow(0.86, 0.12, 0.05, 0.35);
  behind.position.set(0, 0.62, -0.2285);
  desk.add(behind, flat(shadow(0.84, 0.36, 0.07, 0.55), 0, 0.002, 0));

  // --- the drawer ---
  const drawer = new THREE.Group();
  const wood = warm(0x8a6a48, 0.1, 0.85);
  drawer.add(rounded(0.476, 0.086, 0.014, 0.004, warm(0x3a5145, 0.2, 0.4), 0, 0.668, 0.194), box(0.45, 0.006, 0.34, wood, 0, 0.63, 0.018), box(0.006, 0.05, 0.34, wood, -0.225, 0.655, 0.018), box(0.006, 0.05, 0.34, wood, 0.225, 0.655, 0.018));
  const rose = new THREE.Group();
  rose.position.set(0, 0.668, 0.203);
  for (let i = 0; i < 5; i++) {
    // Red, like the one on the key.
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.017, 20, 14), warm(0xa8323a, 0.12, 0.4));
    const a = (i / 5) * Math.PI * 2 + 0.3;
    petal.scale.z = 0.2;
    petal.position.set(Math.cos(a) * 0.0185, Math.sin(a) * 0.0185, 0);
    rose.add(petal);
  }
  const middle = new THREE.Mesh(new THREE.CylinderGeometry(0.0078, 0.0085, 0.007, 28), brass);
  middle.rotation.x = Math.PI / 2;
  rose.add(middle, box(0.0026, 0.0085, 0.0084, dark, 0, -0.001, 0));
  drawer.add(rose);
  const scales = texture(1000, 1240, (c) => scalesPage(c, first.cups.puzzle.scales));
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.186), lit(scales, 0.24));
  drawer.add(flat(sheet, -0.1, 0.6355, 0.09, 0.08), flat(shadow(0.145, 0.18, 0.008, 0.5), -0.098, 0.6345, 0.092, 0.08));
  desk.add(drawer);
  scene.add(desk);
  block([0.65, 2.05, 1.59, 2.5]);
  addSpot(vec(1.12, 0.668, 2.07), 0.5, 0.2, 'north', 0.12);
  const drawerSpot = addSpot(vec(1.12, 0.64, 1.93), 0.42, 0.24, vec(0, 1, -0.7));
  const lock = addTarget(vec(1.12, 0.668, 2.07), [0.48, 0.13, 0.05], () => (hasKey() ? 'Unlock' : 'Locked'), () => {
    if (hasKey()) onIntent({ type: 'desk/unlock' });
    else {
      rattle = 1;
      audio.play('switch_off', { position: vec(1.12, 0.67, 2.07), gain: 0.5, rate: 0.8 });
    }
  });
  const sheetHit = addTarget(vec(1.22, 0.65, 1.93), [0.17, 0.05, 0.22], 'Look at the page', reads('scales', scales));

  // --- the wireless ---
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
  const scale = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.028), lit(dial, 0.35, 0.5));
  scale.position.set(0.072, 0.135, 0.0628);
  const scaleRim = new THREE.Mesh(frame(0.106, 0.034, 0.003, 0.003, 0.003), brass);
  scaleRim.position.set(0.072, 0.135, 0.062);
  set.add(planed(rounded(0.3, 0.19, 0.125, 0.016, oak, 0, 0.099, 0)), speaker, hoop, scale, scaleRim);
  for (const x of [0.045, 0.1]) {
    const turn = rod(0.0125, 0.014, 0.016, brass, x, 0.066, 0.069);
    turn.rotation.x = Math.PI / 2;
    set.add(turn);
  }
  desk.add(set, flat(shadow(0.29, 0.12, 0.018, 0.6), 0.223, 0.7512, -0.045, 0.16));

  // --- the photos ---
  const wooden = warm(0x5a3b24, 0.1, 0.5);
  const mount = warm(0xe9dcc0, 0.1, 0.9);
  const frames = Array.from({ length: 7 }, (_, i) => {
    const photo = first.photos.puzzle.photos[i];
    const map = photo ? texture(640, 1000, (c) => paper(c, 640, 1000, '#f4ecd9', 0.1)) : texture(64, 100, (c) => paper(c, 64, 100, '#cdbb96', 0.3));
    if (photo) birthdayPhoto(map, photo.child, photo.reaches, photo.cake);
    const group = new THREE.Group();
    // Looking south, left is east.
    const at = vec(ROW.x + (3 - i) * ROW.step, ROW.y + Math.sin(i * 2.4) * 0.004, ROW.z);
    group.position.copy(at);
    group.rotation.set(0, Math.PI, Math.sin(i * 1.9) * 0.012);
    const cast = shadow(0.16, 0.24, 0.012, 0.5);
    cast.position.set(0.005, -0.009, 0.0006);
    const rim = new THREE.Mesh(frame(0.164, 0.247, 0.0115, 0.013, 0.003), photo ? wooden : brass);
    group.add(cast, box(0.144, 0.226, 0.004, [mount, mount, mount, mount, lit(map, 0.15), mount], 0, 0, 0.004), rim);
    scene.add(group);
    if (photo) addTarget(at, [0.17, 0.26, 0.04], 'Look at the photo', reads(`birthday${i}`, map));
    return { group, map };
  });
  addSpot(vec(ROW.x + 1.5 * ROW.step, ROW.y, ROW.z), 0.76, 0.3, 'north');
  addSpot(vec(ROW.x - 1.5 * ROW.step, ROW.y, ROW.z), 0.76, 0.3, 'north');

  let openAt = first.photos.desk ? 1 : 0;
  let rattle = 0;
  const reach = () => {
    live(lock, !state.photos.desk);
    live(sheetHit, state.photos.desk);
    drawerSpot.off = !state.photos.desk;
  };
  return {
    /** The last frame, empty until the end. */
    lastFrame: frames[6]!,
    apply(next: GameState, initial: boolean) {
      if (!initial && next.photos.desk && !state.photos.desk) audio.play('switch_on', { position: AT, rate: 0.7 });
      if (initial) openAt = next.photos.desk ? 1 : 0;
      state = next;
      reach();
    },
    update(dt: number, now: number) {
      openAt = THREE.MathUtils.damp(openAt, state.photos.desk ? 1 : 0, 3.2, dt);
      rattle = Math.max(0, rattle - dt * 3);
      drawer.position.z = 0.24 * openAt + Math.sin(now * 50) * 0.002 * rattle;
      sheet.visible = openAt > 0.02;
    },
  };
}
