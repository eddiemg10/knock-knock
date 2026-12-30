import * as THREE from 'three';
import type { ArmPose, GameState, IcingState, Intent, Role } from '../core/types';
import { armAt, idle, linesOf, move, pack, reach, slip, type Point } from '../puzzles/icing';
import { createArm } from './arm';
import type { CabinAudio } from './audio';
import { cakeTop } from './icing-draw';
import type { LampLight } from './materials';
import type { AddTarget, Facing, Spot } from './opening';

/**
 * Grandad's icing arm. The living room pulls the red handle over a bare board,
 * and learns nothing there about how it goes: no sound, no words, no icing. The
 * kitchen sees the nozzle, the pattern and the icing, and does the talking.
 */
export interface Pull {
  /** The mouse or finger moved, in board radii: x to the right, y down. */
  move(dx: number, dy: number): void;
  end(): void;
}
interface Deps {
  role: Role;
  scene: THREE.Scene;
  room: THREE.Object3D;
  audio: CabinAudio;
  lamplight: LampLight;
  addTarget: AddTarget;
  addSpot(at: THREE.Vector3, w: number, h: number, facing: Facing, rise?: number): Spot;
  onIntent(intent: Intent): void;
  onArm(arm: ArmPose): void;
  say(text: string): void;
  /** Call from a press: until the button or finger comes up, its movement goes here and not to the camera. */
  pull(handlers: Pull): void;
  /** Lean in to a spot, or face it again. */
  lean(spot: Spot): void;
}
/** The cake has risen and stands under the nozzle this long after the oven door shut, in seconds. */
const OUT = 9.5;
/** How far ahead of the heavy arm the hand can get. */
const LEAD = 0.22;
const SEND_EVERY = 1 / 20;
const live = (hit: THREE.Object3D, on: boolean) => hit.layers.set(on ? 0 : 1);
const far = ({ line, flower, solved }: IcingState) => (solved ? Infinity : line * 100 + flower);

export function createIcing(deps: Deps, first: GameState) {
  const { role, scene, room, lamplight } = deps;
  const device = createArm({ role, scene, room, lamplight });
  /** Seconds since the oven door shut. Never counts for somebody who arrives later. */
  let baked = first.oven.baking ? Infinity : 0;
  let baking = first.oven.baking;
  const part = role === 'living' ? handle(deps, device, first.icing) : nozzle(deps, device, first.icing);
  return {
    /** The top of the cake, for whoever makes the cake. Kitchen only. */
    top: device.top,
    apply({ oven, icing }: GameState, initial: boolean) {
      baking = oven.baking;
      if (initial) baked = baking ? Infinity : 0;
      part.apply(icing, initial);
    },
    update(dt: number, now: number) {
      if (baking) baked += dt;
      part.update(dt, now, baked >= OUT);
      device.update(dt);
    },
    setArm: (arm: ArmPose) => part.setArm(arm),
  };
}
type Device = ReturnType<typeof createArm>;

function handle({ addTarget, addSpot, onIntent, onArm, pull, lean }: Deps, { at, radius, set }: Device, first: IcingState) {
  /** This room's own copy: it runs ahead of the shared one by as long as a message takes. */
  let mine = first;
  let arm = armAt(first);
  let working = false;
  /** Where the hand is, while it holds on. */
  let hand: [number, number] | null = null;
  const spot = addSpot(at, radius * 2.9, radius * 2.9, 'west');
  const board = addTarget(at.clone().add(new THREE.Vector3(-0.05, 0, 0)), [0.1, radius * 2.1, radius * 2.1], '', () => {
    lean(spot);
    hand = [arm.x, arm.y];
    pull({
      move(dx, dy) {
        if (!hand) return;
        const [x, y] = [hand[0] + dx - arm.x, hand[1] + dy - arm.y];
        const k = Math.min(1, LEAD / (Math.hypot(x, y) || 1));
        hand = [arm.x + x * k, arm.y + y * k];
      },
      end: () => (hand = null),
    });
  });
  board.userData.pulls = true;

  const sent = { x: NaN, y: NaN, icing: false, at: -1, again: 0 };
  const send = (now: number) => {
    const same = Math.abs(arm.x - sent.x) + Math.abs(arm.y - sent.y) < 1e-4 && arm.icing === sent.icing;
    // The last place is said a few more times, in case it was the one that got lost.
    if (now - sent.at < (same ? 0.4 : SEND_EVERY) || (same && sent.again > 3)) return;
    Object.assign(sent, { x: arm.x, y: arm.y, icing: arm.icing, at: now, again: same ? sent.again + 1 : 0 });
    onArm({ x: arm.x, y: arm.y, icing: arm.icing });
  };
  return {
    apply(icing: IcingState, initial: boolean) {
      if (!initial && far(icing) <= far(mine)) return;
      mine = icing;
      if (!initial) return;
      arm = armAt(icing);
      working = false;
    },
    update(dt: number, now: number, out: boolean) {
      const start = out && !mine.solved;
      if (start && !working) arm = armAt(mine, arm);
      working = start;
      let way: Point | null = null;
      if (arm.swing) {
        if (hand) hand = [arm.x, arm.y];
      } else if (hand) {
        const [x, y] = [hand[0] - arm.x, hand[1] - arm.y];
        const d = Math.hypot(x, y);
        way = d < 0.012 ? [0, 0] : [(x / d) * Math.min(1, d * 7), (y / d) * Math.min(1, d * 7)];
      }
      if (!working) idle(arm, way, dt);
      else {
        const did = move(arm, linesOf(mine.puzzle)[mine.line]!, way, dt);
        if (did === 'slip') {
          mine = slip(mine);
          onIntent({ type: 'icing/slip' });
        } else if (did) {
          const reached = { line: mine.line, flower: arm.flower, trail: pack(arm.trail) };
          mine = reach(mine, reached.line, reached.flower, reached.trail);
          onIntent({ type: 'icing/reach', ...reached });
          if (did === 'end') arm = armAt(mine, arm);
        }
      }
      set(arm.x, arm.y, hand !== null);
      send(now);
    },
    /** Only a spectator's living room hears where the handle is; a player's own hand decides. */
    setArm({ x, y }: ArmPose) {
      arm.x = x;
      arm.y = y;
    },
  };
}

function nozzle({ addTarget, addSpot, audio, say, lean }: Deps, { at, radius, set, show, top, handle }: Device, first: IcingState) {
  let state = first;
  const start = armAt(first);
  const seen = { x: start.x, y: start.y };
  let to: Point = [start.x, start.y];
  /** The icing since the last flower, as it comes out. */
  let wet: Point[] = [];
  let stale = true;
  const spot = addSpot(at, radius * 2.7, radius * 2.7, new THREE.Vector3(0, 1, 0.5));
  const look = addTarget(at.clone().add(new THREE.Vector3(0, 0.02, 0)), [radius * 2.2, 0.09, radius * 2.2], '', () => lean(spot));
  live(look, false);
  spot.off = true;
  spot.close = 0.32;
  // A slim bag, so that whoever steers sees the flower past it.
  handle.scale.set(0.7, 0.7, 1);
  return {
    apply(icing: IcingState, initial: boolean) {
      const last = state;
      state = icing;
      if (icing === last && !initial) return;
      if (initial) {
        const now = armAt(icing);
        to = [now.x, now.y];
        [seen.x, seen.y] = to;
      }
      wet = [];
      stale = true;
      if (initial || icing.solved === last.solved) {
        if (initial) return;
        if (icing.slips > last.slips) {
          audio.play('paper_put', { position: at, gain: 0.9, rate: 0.7 });
          say('That bit slid off. Back to the last flower.');
        } else if (far(icing) > far(last)) audio.play('hover', { position: at, gain: 2, rate: 1.5 });
      } else if (icing.solved) audio.play('solved', { position: at });
    },
    update(dt: number, _: number, out: boolean) {
      const on = out && !state.solved;
      show(on);
      live(look, on);
      spot.off = !on;
      const k = 1 - Math.exp(-16 * dt);
      seen.x += (to[0] - seen.x) * k;
      seen.y += (to[1] - seen.y) * k;
      set(seen.x, seen.y, false);
      if (!stale || !out || !top) return;
      stale = false;
      const canvas = top.image as HTMLCanvasElement;
      cakeTop(canvas.getContext('2d')!, state, wet, canvas.width);
      top.needsUpdate = true;
    },
    setArm({ x, y, icing }: ArmPose) {
      to = [x, y];
      if (!icing || state.solved) return;
      wet.push([x, y]);
      stale = true;
    },
  };
}
