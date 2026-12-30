import * as THREE from 'three';
import type { GameState, Ingredient, Intent, MixingPuzzle, Role } from '../core/types';
import { INGREDIENTS } from '../puzzles/mixing';
import type { CabinAudio } from './audio';
import { HAND, paper } from './ink';
import { bowlFrom, grandma, paint, picture } from './pictures';
import { box, lit, oakFrom, planed, rounded, shadow, texture, warm, type AddTarget, type Facing, type Reads, type Spot } from './opening';

/**
 * Puzzle 5 in 3D: make the bowl look like the pictures. The kitchen's seven
 * ingredients stand round the mixing bowl; the living room has three snapshots
 * Grandad took of Grandma at that bowl.
 */
interface Deps {
  role: Role;
  puzzle: MixingPuzzle;
  scene: THREE.Scene;
  room: THREE.Object3D;
  audio: CabinAudio;
  puff: THREE.Texture;
  addTarget: AddTarget;
  addSpot(at: THREE.Vector3, w: number, h: number, facing: Facing, rise?: number): Spot;
  onIntent(intent: Intent): void;
  reads: Reads;
  say(text: string): void;
}
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const createMixing = (deps: Deps) => (deps.role === 'kitchen' ? bowl(deps) : snapshots(deps));

const NAMES: Record<Ingredient, string> = { flour: 'the flour', sugar: 'the sugar', milk: 'the milk', eggs: 'an egg', cocoa: 'the cocoa', butter: 'the butter', raspberries: 'the raspberries' };

/** Until the new kitchen brings them: where each thing would be. */
const STAND_IN: Record<string, [THREE.Vector3, THREE.Vector3]> = Object.fromEntries(
  [['mixingbowl', 1.4, -1.5, 0.23, 0.11], ['ingredient-flour', 0.83, -1.49, 0.13, 0.08], ['ingredient-sugar', 1.005, -1.49, 0.13, 0.08], ['ingredient-milk', 1.18, -1.49, 0.13, 0.08], ['ingredient-eggs', 0.8, -1.72, 0.12, 0.08], ['ingredient-cocoa', 0.95, -1.72, 0.1, 0.12], ['ingredient-butter', 1.1, -1.72, 0.12, 0.06], ['ingredient-raspberries', 1.25, -1.72, 0.12, 0.08]].map(([name, x, z, w, h]) => [name, [vec(x as number, 0.902 + (h as number) / 2, z as number), vec(w as number, h as number, w as number)]]),
);

function bowl({ scene, audio, puff, addTarget, addSpot, onIntent, say }: Deps) {
  scene.updateMatrixWorld(true);
  const place = (name: string) => {
    const it = scene.getObjectByName(name);
    if (!it) return new THREE.Box3().setFromCenterAndSize(...STAND_IN[name]!);
    return new THREE.Box3().setFromObject(it);
  };
  const around = place('mixingbowl');
  const at = around.getCenter(vec(0, 0, 0));
  const rim = Math.min(around.max.x - around.min.x, around.max.z - around.min.z) / 2;

  let state: GameState | null = null;
  const inside = picture(512, 512, bowlFrom([], false));
  const surface = new THREE.Mesh(
    new THREE.CircleGeometry(rim * 0.86, 48),
    new THREE.MeshStandardMaterial({ map: inside.map, transparent: true, roughness: 0.6, emissive: 0xffffff, emissiveMap: inside.map, emissiveIntensity: 0.1 }),
  );
  surface.rotation.x = -Math.PI / 2;
  surface.position.set(at.x, 0, at.z);
  scene.add(surface);

  const full = () => state?.mixing.bowl.length === INGREDIENTS.length;
  const bowlHit = addTarget(at.clone(), [rim * 2, around.max.y - around.min.y + 0.02, rim * 2], 'Mix', () => {
    if (!state) return;
    if (full()) return onIntent({ type: 'bowl/mix' });
    say(state.mixing.bowl.length ? 'Not everything is in yet.' : 'Nothing to mix yet.');
  });
  addSpot(vec(at.x, around.max.y, at.z), rim * 2.3, rim * 2.3, vec(0, 1, 0.35).normalize());
  const hits = INGREDIENTS.map((what) => {
    const area = place(`ingredient-${what}`);
    const size = area.getSize(vec(0, 0, 0));
    return addTarget(
      area.getCenter(vec(0, 0, 0)),
      [Math.max(0.08, size.x), Math.max(0.07, size.y), Math.max(0.08, size.z)],
      () => (state?.mixing.bowl.includes(what) ? `Take ${NAMES[what]} out again` : `Put in ${NAMES[what]}`),
      () => {
        if (!state) return;
        const deep = state.mixing.bowl.indexOf(what);
        if (deep >= 0 && deep < state.mixing.bowl.length - 1) say('Out it comes, and everything on top of it.');
        onIntent({ type: 'bowl/put', what });
      },
    );
  });

  const cloud = Array.from({ length: 9 }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, opacity: 0, color: 0xf3ead9 }));
    scene.add(s);
    return { s, a: (i / 9) * Math.PI * 2 };
  });
  let burst = 0;
  let level = 0;
  let stir = 0;

  return {
    apply(next: GameState, initial: boolean) {
      const last = initial ? null : state;
      state = next;
      const { mixing, cups, oven } = next;
      const on = cups.solved && !mixing.solved;
      for (const hit of [bowlHit, ...hits]) hit.layers.set(on ? 0 : 1);
      surface.visible = !oven.baking && (mixing.bowl.length > 0 || mixing.solved);
      inside.show(bowlFrom(mixing.bowl, mixing.solved));
      if (!last) return;
      if (mixing.tries > last.mixing.tries) {
        stir = 1;
        if (mixing.solved) audio.play('solved');
        else {
          burst = 1;
          audio.play('paper_put', { position: at, gain: 1.3, rate: 0.6 });
          say('Hmm. Hers never looked like that.');
        }
      } else if (mixing.bowl.length !== last.mixing.bowl.length) audio.play(mixing.bowl.length > last.mixing.bowl.length ? 'paper_pick' : 'paper_put', { position: at, rate: 1.3 });
    },
    update(dt: number) {
      const count = state ? (state.mixing.solved ? INGREDIENTS.length : state.mixing.bowl.length) : 0;
      level = THREE.MathUtils.damp(level, count / INGREDIENTS.length, 5, dt);
      const high = around.min.y + (around.max.y - around.min.y) * (0.45 + 0.4 * level);
      surface.position.y = high;
      surface.scale.setScalar(0.8 + 0.2 * level);
      stir = Math.max(0, stir - dt * 0.8);
      surface.rotation.z = stir > 0 ? Math.sin(stir * 12) * 0.5 * stir : 0;
      burst = Math.max(0, burst - dt * 0.55);
      for (const { s, a } of cloud) {
        const t = 1 - burst;
        s.position.set(at.x + Math.cos(a) * 0.2 * t, around.max.y + t * 0.2, at.z + Math.sin(a) * 0.14 * t);
        s.scale.setScalar(0.1 + t * 0.3);
        s.material.opacity = burst > 0 ? 0.45 * burst : 0;
      }
    },
  };
}

/** South wall, above the coat hooks. */
const ALBUM = vec(-0.3, 1.98, 2.49);
const HEADING = ["Her birthday cake. She won't tell me what goes in when,", "so I'm collecting evidence."];
const NOTES = ['Caught her again.', '"Put that camera down and pass me the spoon."', "She says I'm in the way. I am."];

function snapshots({ puzzle, scene, room, audio, addTarget, addSpot, reads }: Deps) {
  const oak = oakFrom(room);
  const W = 0.84;
  const H = 0.47;
  const TW = 1800;
  const TH = 1007;
  const pen = (c: CanvasRenderingContext2D, size: number) => {
    c.fillStyle = '#2b3247';
    c.textAlign = 'center';
    c.font = `600 ${size}px ${HAND}`;
  };
  const map = texture(TW, TH, (c) => {
    paper(c, TW, TH, '#d9c7a2', 0.2);
    pen(c, 68);
    HEADING.forEach((line, i) => c.fillText(line, TW / 2, 82 + i * 68));
  });
  puzzle.snapshots.forEach((bowl, i) =>
    paint(grandma(i, bowl), (image) => {
      const c = (map.image as HTMLCanvasElement).getContext('2d')!;
      c.save();
      c.translate(320 + i * 580, 582 + [6, -8, 8][i]!);
      c.rotate([-0.025, 0.014, 0.028][i]!);
      c.shadowColor = 'rgba(50,30,10,.45)';
      c.shadowBlur = 22;
      c.shadowOffsetY = 8;
      c.fillStyle = '#fbfaf5';
      c.fillRect(-268, -350, 536, 712);
      c.shadowColor = 'transparent';
      c.drawImage(image, -246, -328, 492, 512);
      pen(c, 50);
      const words = NOTES[i]!.split(' ');
      const lines = [''];
      for (const word of words) {
        const longer = `${lines[lines.length - 1]} ${word}`.trim();
        if (c.measureText(longer).width > 480) lines.push(word);
        else lines[lines.length - 1] = longer;
      }
      lines.forEach((line, k) => c.fillText(line, 0, 244 + k * 52 + (lines.length === 1 ? 24 : 0)));
      c.restore();
      map.needsUpdate = true;
    }),
  );
  const g = new THREE.Group();
  g.position.copy(ALBUM);
  g.rotation.y = Math.PI;
  const cream = warm(0xe9dcc0, 0.1, 0.9);
  const cast = shadow(W + 0.04, H + 0.04, 0.03, 0.5);
  cast.position.set(0.006, -0.014, 0.0008);
  g.add(cast, box(W, H, 0.006, [cream, cream, cream, cream, lit(map, 0.14), cream], 0, 0, 0.007));
  for (const k of [-1, 1]) g.add(planed(rounded(W + 0.04, 0.022, 0.022, 0.003, oak, 0, k * (H / 2 + 0.009), 0.011)), planed(rounded(0.022, H + 0.004, 0.0215, 0.003, oak, k * (W / 2 + 0.009), 0, 0.011)));
  scene.add(g);
  const face = ALBUM.clone().setZ(ALBUM.z - 0.02);
  addTarget(face, [W, H, 0.04], 'Look at the photos', reads('Grandma mixing', map));
  addSpot(face, W * 1.04, H * 1.06, 'north');

  let state: GameState | null = null;
  return {
    apply(next: GameState, initial: boolean) {
      if (!initial && state && next.mixing.solved && !state.mixing.solved) audio.play('solved', { position: ALBUM });
      state = next;
    },
    update() {},
  };
}
