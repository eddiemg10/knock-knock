import * as THREE from 'three';
import type { GameState, Intent, OvenPuzzle, Programme, Role } from '../core/types';
import { MARKS, TIMER_MAX } from '../puzzles/oven';
import type { CabinAudio } from './audio';
import { HAND, dish, paper } from './ink';
import { flat } from './level';
import type { LampLight } from './materials';
import { box, lit, rod, rounded, shadow, texture, warm, type AddTarget, type Facing, type Reads, type Spot } from './opening';

/**
 * Puzzle 7 in 3D. The kitchen has an oven dial without numbers and three
 * drawings of dishes; the living room has the radio guide and granny's timer.
 * Each holds their own half until both do.
 */
interface Deps {
  role: Role;
  puzzle: OvenPuzzle;
  scene: THREE.Scene;
  audio: CabinAudio;
  puff: THREE.Texture;
  lamplight: LampLight;
  addTarget: AddTarget;
  addSpot(at: THREE.Vector3, w: number, h: number, facing: Facing, rise?: number): Spot;
  onIntent(intent: Intent): void;
  reads: Reads;
  /** Call from a press: `letGo` runs once the button or finger comes up. */
  grab(letGo: () => void): void;
}
type C = CanvasRenderingContext2D;
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const INK = '#3a2c22';
export const HOLD_BAKE = 'Hold to bake';

/** Off is at the bottom; the marks go round from there, clockwise. */
const angleOf = (mark: number) => -Math.PI / 2 - (mark * Math.PI * 2) / (MARKS + 1);
function dialFace(c: C, x: number, y: number, r: number, pointer: number | null) {
  c.save();
  c.translate(x, y);
  c.lineCap = 'round';
  c.strokeStyle = c.fillStyle = INK;
  c.lineWidth = r * 0.035;
  c.beginPath();
  c.arc(0, 0, r * 0.96, 0, 7);
  c.stroke();
  for (let m = 1; m <= MARKS; m++) {
    const a = -angleOf(m);
    c.lineWidth = r * 0.055;
    c.beginPath();
    c.moveTo(Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68);
    c.lineTo(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85);
    c.stroke();
  }
  c.lineWidth = r * 0.04;
  c.beginPath();
  c.arc(0, r * 0.77, r * 0.075, 0, 7);
  c.stroke();
  if (pointer !== null) {
    const a = -angleOf(pointer);
    c.strokeStyle = '#a8321f';
    c.lineWidth = r * 0.11;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6);
    c.stroke();
    c.fillStyle = '#a8321f';
    c.beginPath();
    c.arc(0, 0, r * 0.13, 0, 7);
    c.fill();
  }
  c.restore();
}

const DISH = { pie: 0, roast: 1, biscuits: 2 } as const;
export const dishesPage = ({ dishes }: OvenPuzzle) =>
  texture(720, 900, (c) => {
    paper(c, 720, 900, '#efe6d0');
    dishes.forEach((d, i) => {
      const y = 165 + i * 285;
      dish(c, DISH[d.dish], 135, y + 85, 190);
      dialFace(c, 355, y, 108, d.mark);
      c.fillStyle = INK;
      c.textAlign = 'center';
      c.font = `700 92px ${HAND}`;
      c.fillText(String(d.minutes), 590, y + 14);
      c.font = `600 50px ${HAND}`;
      c.fillText('minutes', 590, y + 66);
    });
  });

const stroke = (c: C, d: string, fill: string | null = null) => {
  const p = new Path2D(d);
  if (fill) {
    c.fillStyle = fill;
    c.fill(p);
  }
  c.stroke(p);
};
/** In a box of 100. */
const PICTURE: Record<Programme, { name: string; draw(c: C): void }> = {
  news: { name: 'The News', draw: (c) => stroke(c, 'M14 22 L78 22 L78 84 L14 84Z M78 38 L90 38 L90 78 Q88 84 80 84 M24 34 L68 34 M24 48 L44 48 L44 66 L24 66Z M52 48 L68 48 M52 57 L68 57 M52 66 L68 66 M24 75 L68 75', '#efe6d0') },
  play: { name: 'The Play', draw: (c) => stroke(c, 'M12 20 Q32 30 54 20 Q56 58 33 66 Q10 58 12 20Z M23 36 q5 -4 9 0 M37 36 q5 -4 9 0 M24 48 Q33 58 43 48 M58 40 Q74 46 90 38 Q92 76 72 86 Q56 80 54 66 M66 56 q5 -4 8 0 M78 55 q4 -4 8 0 M66 74 Q74 64 83 73', '#e0b46c') },
  music: { name: 'Music', draw: (c) => stroke(c, 'M36 74 L36 24 L78 16 L78 66 M36 36 L78 28 M36 74 q-2 12 -13 11 q-10 -3 -4 -12 q8 -7 17 1 M78 66 q-2 12 -13 11 q-10 -3 -4 -12 q8 -7 17 1', null) },
  football: { name: 'Football', draw: (c) => stroke(c, 'M50 14 A36 36 0 1 1 49.9 14Z M50 36 L64 46 L59 62 L41 62 L36 46Z M50 36 L50 15 M64 46 L84 40 M59 62 L70 80 M41 62 L30 80 M36 46 L16 40', '#efe6d0') },
  garden: { name: 'Gardening', draw: (c) => stroke(c, 'M26 46 L70 46 L64 86 L32 86Z M70 54 L92 34 M86 30 L96 40 M26 54 Q8 56 14 72 Q20 80 30 74 M36 46 Q36 26 60 46', '#8fa08a') },
  story: { name: 'Story Time', draw: (c) => stroke(c, 'M50 28 Q30 16 10 24 L10 78 Q30 70 50 82 Q70 70 90 78 L90 24 Q70 16 50 28Z M50 28 L50 82 M20 38 Q32 34 42 40 M20 50 Q32 46 42 52 M58 40 Q70 34 80 38 M58 52 Q70 46 80 50', '#efe6d0') },
  dance: { name: 'Dance Band', draw: (c) => stroke(c, 'M10 46 L58 46 L82 28 L82 76 L58 58 L10 58Z M24 46 L24 34 M34 46 L34 34 M44 46 L44 34 M24 58 Q34 82 46 58', '#d9a93f') },
};
const clock = (at: number) => `${((Math.floor(at / 60) + 11) % 12) + 1}:${String(at % 60).padStart(2, '0')}`;
export const guidePage = ({ guide }: OvenPuzzle) =>
  texture(760, 1040, (c) => {
    paper(c, 760, 1040, '#e8dcc0');
    c.fillStyle = '#8f4128';
    c.fillRect(0, 0, 760, 150);
    c.fillStyle = '#f1e7cf';
    c.textAlign = 'center';
    c.font = '700 84px Georgia, serif';
    c.fillText('Wireless', 380, 102);
    guide.forEach(({ programme, at }, i) => {
      const y = 170 + i * 140;
      c.strokeStyle = 'rgba(58,44,34,.35)';
      c.lineWidth = 2;
      if (i) {
        c.beginPath();
        c.moveTo(60, y);
        c.lineTo(700, y);
        c.stroke();
      }
      c.fillStyle = INK;
      c.textAlign = 'right';
      c.font = '700 60px Georgia, serif';
      c.fillText(clock(at), 226, y + 90);
      c.save();
      c.translate(262, y + 15);
      c.scale(1.1, 1.1);
      c.strokeStyle = INK;
      c.lineWidth = 3.4;
      c.lineJoin = c.lineCap = 'round';
      PICTURE[programme].draw(c);
      c.restore();
      c.fillStyle = INK;
      c.textAlign = 'left';
      c.font = 'italic 54px Georgia, serif';
      c.fillText(PICTURE[programme].name, 408, y + 88);
    });
  });

/** A small lamp each: mine, and my partner's. */
function lamps(at: THREE.Vector3, gap: number) {
  const group = new THREE.Group();
  group.position.copy(at);
  const glow = [-1, 1].map((side) => {
    const m = new THREE.MeshStandardMaterial({ color: 0x4a3420, roughness: 0.3, emissive: 0xff9a3c, emissiveIntensity: 0 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 20, 14), m);
    bulb.position.x = (side * gap) / 2;
    group.add(bulb);
    return m;
  });
  return {
    group,
    update(state: GameState | null, role: Role, dt: number, now: number) {
      const oven = state?.oven;
      const on = [oven?.holding[role], oven?.holding[role === 'kitchen' ? 'living' : 'kitchen']];
      glow.forEach((m, i) => {
        // The partner's beats while it waits for mine.
        const to = oven?.baking ? 3 : on[i] ? (i && !on[0] ? 2 + Math.sin(now * 5) : 3.4) : 0.04;
        m.emissiveIntensity = THREE.MathUtils.damp(m.emissiveIntensity, to, 12, dt);
      });
    },
  };
}

export function createOven(deps: Deps) {
  return deps.role === 'kitchen' ? kitchen(deps) : living(deps);
}

/** In the middle of the cooker's front, between the knobs. */
const DIAL = vec(0, 0.827, -1.3705);
const DOOR = vec(-0.2, 0.62, -1.33);

function kitchen({ scene, audio, puff, lamplight, addTarget, addSpot, onIntent, grab }: Deps) {
  const role = 'kitchen';
  let state: GameState | null = null;
  const brass = warm(0xa07a45, 0.008, 0.36, 0.85);
  const R = 0.043;
  const dial = new THREE.Group();
  dial.position.copy(DIAL);
  const ring = new THREE.Mesh(new THREE.LatheGeometry(([[0.6 * R, 0], [R + 0.008, 0], [R + 0.01, 0.006], [R + 0.004, 0.014], [R - 0.003, 0.013], [R - 0.004, 0.006]] as const).map(([x, y]) => new THREE.Vector2(x, y)), 64), brass);
  ring.rotation.x = Math.PI / 2;
  const face = new THREE.Mesh(
    new THREE.CircleGeometry(R, 64),
    lit(
      texture(512, 512, (c) => {
        c.fillStyle = '#efe6d3';
        c.fillRect(0, 0, 512, 512);
        dialFace(c, 256, 256, 250, null);
      }),
      0.015,
      0.4,
    ),
  );
  face.position.z = 0.0065;
  const hand = new THREE.Group();
  hand.position.z = 0.009;
  hand.add(rounded(R * 0.7, 0.006, 0.004, 0.0018, warm(0x9a3520, 0.02, 0.4), R * 0.27, 0, 0.002));
  const cap = rod(R * 0.13, R * 0.16, 0.008, brass, 0, 0, 0.003);
  cap.rotation.x = Math.PI / 2;
  hand.add(cap);
  // The enamel plate behind it, with a small lamp on either side.
  const pair = lamps(vec(0, 0.003, 0.004), 0.142);
  dial.add(rounded(0.184, 0.046, 0.005, 0.002, brass, 0, 0.003, -0.002), rounded(0.176, 0.038, 0.005, 0.002, warm(0xefe6d3, 0.012, 0.25), 0, 0.003, -0.0012), ring, face, hand, pair.group);
  scene.add(dial);
  lamplight(dial);
  addSpot(DIAL, 0.21, 0.15, 'south');

  // Click the right half to turn it on by one, the left half to turn it back.
  const turn = (by: number) => () => {
    if (!state) return;
    audio.play('switch_on', { position: DIAL, gain: 0.45, rate: 1.7 });
    onIntent({ type: 'oven/turn', mark: (state.oven.mark + by + MARKS + 1) % (MARKS + 1) });
  };
  const hits = [
    addTarget(DIAL.clone().add(vec(-R / 2 - 0.004, 0, 0.02)), [R + 0.008, R * 2.1, 0.04], 'Turn it back', turn(-1)),
    addTarget(DIAL.clone().add(vec(R / 2 + 0.004, 0, 0.02)), [R + 0.008, R * 2.1, 0.04], 'Turn it on', turn(1)),
  ];
  const doorHit = addTarget(DOOR, [0.46, 0.38, 0.09], HOLD_BAKE, () => {
    onIntent({ type: 'oven/hold', on: true });
    grab(() => onIntent({ type: 'oven/hold', on: false }));
  });

  const smoke = Array.from({ length: 10 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, opacity: 0, color: 0x9a948c }));
    s.visible = false;
    scene.add(s);
    return s;
  });
  let coughed = -1;
  let time = 0;
  return {
    apply(next: GameState, initial: boolean) {
      const last = initial ? null : state;
      state = next;
      const on = next.fellows.solved && !next.oven.baking;
      for (const hit of [...hits, doorHit]) hit.layers.set(on ? 0 : 1);
      if (!last) hand.rotation.z = angleOf(next.oven.mark);
      if (last && next.oven.holding.living && !last.oven.holding.living) audio.play('switch_on', { position: DIAL, gain: 0.5, rate: 0.9 });
      if (last && next.oven.tries > last.oven.tries) {
        if (next.oven.baking) audio.play('solved', { position: DOOR });
        else {
          coughed = time;
          audio.play('power_down', { position: DOOR, gain: 0.6, rate: 1.5 });
        }
      }
    },
    update(dt: number, now: number) {
      time = now;
      const to = angleOf(state?.oven.mark ?? 0);
      const away = THREE.MathUtils.euclideanModulo(to - hand.rotation.z + Math.PI, Math.PI * 2) - Math.PI;
      hand.rotation.z += away * (1 - Math.exp(-14 * dt));
      pair.update(state, role, dt, now);
      smoke.forEach((s, k) => {
        const t = (now - coughed - (k % 5) * 0.09) / 1.6;
        s.visible = coughed >= 0 && t > 0 && t < 1;
        if (!s.visible) return;
        s.position.set(DOOR.x + ((k * 7) % 10) * 0.04 - 0.18, 0.78 + t * 0.55, -1.28 + t * 0.14);
        s.scale.setScalar(0.08 + t * 0.3);
        s.material.opacity = 0.2 * (1 - t);
      });
    },
  };
}

/** The desk against the south wall: its middle, on the floor. */
const DESK = vec(1.12, 0.7505, 2.27);
const FACE_MAX = 75;

function living({ puzzle, scene, audio, addTarget, addSpot, onIntent, reads, grab }: Deps) {
  const role = 'living';
  let state: GameState | null = null;
  const desk = new THREE.Group();
  desk.position.copy(DESK);
  desk.rotation.y = Math.PI;
  scene.add(desk);
  desk.updateMatrixWorld(true);

  // What is on this afternoon, folded so the times are up.
  const guide = guidePage(puzzle);
  const edge = warm(0xd9c8a4, 0.1, 0.9);
  const at = vec(-0.1, 0.003, 0.075);
  desk.add(flat(box(0.125, 0.171, 0.004, [edge, edge, edge, edge, lit(guide, 0.14), edge]), at.x, at.y, at.z, -0.16), flat(shadow(0.12, 0.165, 0.008, 0.5), at.x + 0.002, 0.0006, at.z + 0.003, -0.16));
  const guideAt = desk.localToWorld(at.clone());
  addTarget(guideAt.clone().setY(guideAt.y + 0.012), [0.15, 0.03, 0.19], 'Look at the guide', reads('guide', guide));
  addSpot(guideAt, 0.2, 0.24, vec(0, 1, -0.7));

  // Granny's timer: minutes in fives, and a button on top that both have to hold.
  const green = warm(0x3f5a4b, 0.18, 0.35);
  const brass = warm(0xb08d57, 0.08, 0.32, 0.85);
  const R = 0.066;
  const timer = new THREE.Group();
  timer.position.set(-0.33, 0, -0.06);
  timer.rotation.y = 0.12;
  const body = new THREE.Group();
  body.position.y = R + 0.02;
  body.rotation.x = -0.22;
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.007, R + 0.011, 0.05, 64), green);
  drum.rotation.x = Math.PI / 2;
  const angle = (minutes: number) => Math.PI / 2 - (minutes / (FACE_MAX + 5)) * Math.PI * 2;
  const face = new THREE.Mesh(
    new THREE.CircleGeometry(R, 64),
    lit(
      texture(640, 640, (c) => {
        c.fillStyle = '#f3ead6';
        c.fillRect(0, 0, 640, 640);
        c.fillStyle = c.strokeStyle = INK;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.lineWidth = 7;
        for (let m = 0; m <= FACE_MAX; m += 5) {
          const a = -angle(m);
          c.beginPath();
          c.moveTo(320 + Math.cos(a) * 306, 320 + Math.sin(a) * 306);
          c.lineTo(320 + Math.cos(a) * (m % 10 ? 278 : 264), 320 + Math.sin(a) * (m % 10 ? 278 : 264));
          c.stroke();
          c.font = `700 ${m % 10 ? 44 : 64}px Georgia, serif`;
          c.fillText(String(m), 320 + Math.cos(a) * 218, 320 + Math.sin(a) * 218);
        }
      }),
      0.16,
      0.4,
    ),
  );
  face.position.z = 0.0256;
  const hand = new THREE.Group();
  hand.position.z = 0.028;
  const red = warm(0xa8321f, 0.2, 0.4);
  hand.add(rounded(R * 0.52, 0.006, 0.004, 0.002, red, R * 0.24, 0, 0.002));
  const cap = rod(0.009, 0.011, 0.01, brass, 0, 0, 0.004);
  cap.rotation.x = Math.PI / 2;
  hand.add(cap);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R + 0.002, 0.0035, 10, 64), brass);
  rim.position.z = 0.025;
  const button = rod(0.014, 0.014, 0.026, brass, 0, R + 0.018, 0);
  const pair = lamps(vec(0, -R * 0.42, 0.029), 0.024);
  body.add(drum, face, rim, hand, button, pair.group);
  timer.add(body, rounded(0.1, 0.014, 0.07, 0.005, green, 0, 0.007, 0), flat(shadow(0.12, 0.08, 0.016, 0.6), 0, 0.0008, 0.004));
  desk.add(timer);
  desk.updateMatrixWorld(true);
  const dialAt = body.localToWorld(vec(0, 0, 0.03));
  addSpot(dialAt, 0.2, 0.22, vec(0, 0.25, -1), 0.01);

  const set = (by: number) => () => {
    if (!state) return;
    const minutes = state.oven.timer + by;
    if (minutes < 0 || minutes > Math.min(FACE_MAX, TIMER_MAX)) return;
    audio.play('switch_on', { position: dialAt, gain: 0.35, rate: 2 });
    onIntent({ type: 'timer/set', minutes });
  };
  // West is on the right of someone facing the desk.
  const hits = [
    addTarget(dialAt.clone().add(vec(R / 2 + 0.003, -0.006, 0)), [R + 0.004, R * 1.9, 0.06], 'Five minutes less', set(-5)),
    addTarget(dialAt.clone().add(vec(-R / 2 - 0.003, -0.006, 0)), [R + 0.004, R * 1.9, 0.06], 'Five minutes more', set(5)),
  ];
  const buttonHit = addTarget(body.localToWorld(vec(0, R + 0.032, 0)), [0.07, 0.056, 0.07], HOLD_BAKE, () => {
    onIntent({ type: 'oven/hold', on: true });
    grab(() => onIntent({ type: 'oven/hold', on: false }));
  });

  return {
    apply(next: GameState, initial: boolean) {
      const last = initial ? null : state;
      state = next;
      const on = next.fellows.solved && !next.oven.baking;
      for (const hit of [...hits, buttonHit]) hit.layers.set(on ? 0 : 1);
      if (!last) hand.rotation.z = angle(next.oven.timer);
      if (last && next.oven.holding.kitchen && !last.oven.holding.kitchen) audio.play('switch_on', { position: dialAt, gain: 0.5, rate: 0.9 });
      if (last && next.oven.tries > last.oven.tries) audio.play(next.oven.baking ? 'solved' : 'power_down', { position: dialAt, gain: next.oven.baking ? 1 : 0.4, rate: next.oven.baking ? 1 : 1.5 });
    },
    update(dt: number, now: number) {
      hand.rotation.z = THREE.MathUtils.damp(hand.rotation.z, angle(state?.oven.timer ?? 0), 14, dt);
      button.position.y = THREE.MathUtils.damp(button.position.y, R + (state?.oven.holding.living ? 0.007 : 0.018), 18, dt);
      pair.update(state, role, dt, now);
    },
  };
}
