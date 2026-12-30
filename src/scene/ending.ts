import * as THREE from 'three';
import type { GameState, Intent, ItemId, Role } from '../core/types';
import type { CabinAudio } from './audio';
import { PHOTO, paintLastPhoto } from './last-photo';
import { flat } from './level';
import { makeFlame } from './materials';
import { PLACE, lit, rod, texture, warm, type AddTarget, type Facing, type Reads, type Spot } from './opening';

/**
 * The end: the cake rises and comes out to be iced, the candles go under the door
 * to the fire and back, and both players blow them out. The door stays shut. What
 * follows, the camera drawing back from the last photo, is in cutscene.ts.
 */
interface Deps {
  role: Role;
  scene: THREE.Scene;
  audio: CabinAudio;
  puff: THREE.Texture;
  time: { value: number };
  addTarget: AddTarget;
  addSpot(at: THREE.Vector3, w: number, h: number, facing: Facing, rise?: number): Spot;
  onIntent(intent: Intent): void;
  /** Keep the button held; the callback runs when it comes up. */
  grab(letGo: () => void): void;
  holding(): ItemId | null;
  /** Put down what is in hand for good: it is on the cake now. */
  setDown(): void;
  reads: Reads;
  /** Kitchen: the texture the icing arm draws on, while the cake is being iced. */
  cakeTop: THREE.CanvasTexture | null;
  /** The living room's empty frame. */
  frame?: { group: THREE.Group; map: THREE.CanvasTexture };
}
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const CAKE = vec(1.0, 0.902, -1.62);
const OVEN = vec(-0.2, 0.585, -1.334);
/** How long the cake takes, once it is in. */
const RISE = 8;
export const HOLD_BLOW = 'Hold to blow';
const COLOURS = [0xa8323a, 0xd3a637, 0x3f6f95, 0x4b6b3c, 0xc87f3a];

const lathe = (points: [number, number][], m: THREE.Material) => new THREE.Mesh(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 64), m);

/** Five candles: tied in a bunch to carry, or standing round a cake. */
export function makeCandles(time: { value: number }, spread: number) {
  const group = new THREE.Group();
  const flames = COLOURS.map((colour, i) => {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    const x = Math.cos(a) * spread;
    const z = Math.sin(a) * spread;
    const wax = rod(0.0042, 0.0042, 0.07, warm(colour, 0.12, 0.45), x, 0.035, z);
    const wick = rod(0.0008, 0.0008, 0.008, new THREE.MeshStandardMaterial({ color: 0x1d1c1a }), x, 0.074, z);
    const flame = makeFlame(0.017, 0.04, time, i * 2.1 + 0.4);
    flame.position.set(x, 0.074, z);
    group.add(wax, wick, flame);
    return flame;
  });
  if (spread < 0.02) group.add(rod(spread + 0.0055, spread + 0.0055, 0.008, warm(0xa8323a, 0.15, 0.7), 0, 0.03, 0));
  return {
    group,
    /** 0 out, 1 burning straight. */
    burn(level: number) {
      for (const flame of flames) {
        flame.visible = level > 0.02;
        (flame.material as THREE.ShaderMaterial).uniforms.size!.value.set(0.017 * (0.5 + level * 0.5), 0.04 * level);
      }
    },
  };
}

export function createEnding({ role, scene, audio, puff, time, addTarget, addSpot, onIntent, grab, holding, setDown, reads, cakeTop, frame }: Deps, first: GameState) {
  let state = first;
  const live = (hit: THREE.Object3D, on: boolean) => hit.layers.set(on ? 0 : 1);
  const damp = THREE.MathUtils.damp;
  /** Seconds since the cake went in. Never counts for somebody who arrives later. */
  let baked = first.oven.baking ? Infinity : 0;
  /** Out of the oven, to be iced. */
  const out = () => state.oven.baking && baked >= RISE;
  /** Iced, so the candles can go on. */
  const ready = () => out() && state.icing.solved;
  let rang = first.oven.baking;
  const glow = (w: number, h: number, colour: number) =>
    new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: puff, color: colour, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  const wisps = Array.from({ length: 10 }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, opacity: 0, color: 0xd6cdc2 }));
    s.visible = false;
    scene.add(s);
    return { s, i };
  });
  let wispAt = -100;
  const blowing = () => Number(state.ending.blowing.kitchen) + Number(state.ending.blowing.living);
  const hold = () => {
    onIntent({ type: 'candles/blow', on: true });
    grab(() => onIntent({ type: 'candles/blow', on: false }));
  };

  // A few flecks of gold paper, once, when it is over.
  const flecks = Array.from({ length: 46 }, (_, i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.008, 0.012), new THREE.MeshStandardMaterial({ color: [0xd3a637, 0xa8323a, 0xf1e7cf, 0x4b6b3c][i % 4]!, emissive: 0xd3a637, emissiveIntensity: 0.12, roughness: 0.4, side: THREE.DoubleSide }));
    m.visible = false;
    scene.add(m);
    return m;
  });
  let party = -100;
  const partyAt = role === 'kitchen' ? vec(0.7, 0, -0.9) : vec(1.1, 0, 1.5);
  const common = (now: number) => {
    const t = (now - wispAt) / 3;
    for (const { s, i } of wisps) {
      const k = t - i * 0.035;
      s.visible = role === 'kitchen' && k > 0 && k < 1;
      if (!s.visible) continue;
      s.position.set(CAKE.x + Math.sin(i * 2.4 + k * 4) * (0.05 + k * 0.05), CAKE.y + 0.28 + k * 0.45, CAKE.z + Math.cos(i * 2.4) * 0.06);
      s.scale.setScalar(0.025 + k * 0.1);
      s.material.opacity = 0.2 * Math.sin(Math.PI * k);
    }
    flecks.forEach((m, i) => {
      const k = (now - party - (i % 9) * 0.16) / 6;
      m.visible = k > 0 && k < 1;
      if (!m.visible) return;
      m.position.set(partyAt.x + Math.sin(i * 7.3) * 0.9 + Math.sin(now * 1.4 + i) * 0.05, 2.3 - k * 2.28, partyAt.z + Math.cos(i * 4.7) * 0.7);
      m.rotation.set(now * 2.1 + i, now * 1.3 + i * 2, i);
    });
  };
  const celebrate = () => {
    party = time.value;
    [1, 1.26, 1.5].forEach((rate, i) => window.setTimeout(() => audio.play('solved', { rate, gain: 0.8 }), i * 420));
  };

  if (role === 'living') {
    const place = PLACE.living;
    const fire = addTarget(vec(-0.5, 0.42, -2.0), [0.66, 0.66, 0.24], 'Light the candles', () => {
      if (holding() !== 'candles') return;
      onIntent({ type: 'candles/light' });
      audio.play('stove_ignite', { position: vec(-0.5, 0.4, -2), gain: 0.6, rate: 1.4 });
    });
    const door = addTarget(vec(place.wall - 0.11, 0.92, place.door), [0.07, 1.3, 0.86], HOLD_BLOW, hold);
    // The seventh birthday.
    const photo = texture(PHOTO.w, PHOTO.h, (c) => {
      c.fillStyle = '#f7f0df';
      c.fillRect(0, 0, PHOTO.w, PHOTO.h);
    });
    photo.anisotropy = 8;
    // With the icing as they drew it, which is only known at the end.
    let painted = false;
    const develop = () => {
      if (painted || !state.icing.solved) return;
      painted = true;
      paintLastPhoto(photo, state.icing);
    };
    const page = lit(photo, 0.42); // brighter than the others: it has a light of its own
    page.emissive.set(0xfff4e6);
    page.transparent = true;
    page.opacity = 0;
    const picture = new THREE.Mesh(new THREE.PlaneGeometry(0.142, 0.224), page);
    picture.position.z = 0.0068;
    frame?.group.add(picture);
    const halo = glow(0.62, 0.7, 0xffb765);
    halo.position.z = 0.001;
    frame?.group.add(halo);
    let hung = first.ending.won ? 1 : 0;
    const look = frame && addTarget(frame.group.position, [0.172, 0.262, 0.05], 'Look at the photo', reads('cake', photo));
    if (frame) addSpot(frame.group.position, 0.26, 0.32, 'north');
    const reach = () => {
      live(fire, state.icing.solved && !state.ending.lit && holding() === 'candles');
      live(door, state.ending.lit && !state.ending.won && state.items.candles === 'kitchen');
      if (look) live(look, state.ending.won);
    };
    return {
      ready,
      out,
      candleHome: null,
      apply(next: GameState, initial: boolean) {
        if (!initial && next.ending.won && !state.ending.won) celebrate();
        if (initial) hung = next.ending.won ? 1 : 0;
        state = next;
        develop();
        reach();
      },
      update(dt: number, now: number) {
        hung = damp(hung, state.ending.won ? 1 : 0, 3, dt); // up before the camera gets there
        page.opacity = hung;
        picture.visible = hung > 0.01;
        (halo.material as THREE.MeshBasicMaterial).opacity = (state.ending.won ? 0.22 + 0.06 * Math.sin(now * 1.6) : 0) * hung;
        halo.visible = hung > 0.01;
        common(now);
        reach();
      },
    };
  }

  // --- in the oven ---
  const crumb = warm(0xc98d4b, 0.5, 0.8);
  const rising = new THREE.Group();
  rising.position.copy(OVEN);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), crumb);
  dome.scale.set(1, 0.2, 0.08);
  const tinSide = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.052), new THREE.MeshBasicMaterial({ color: 0x1a0c06 }));
  tinSide.position.set(0, -0.022, 0.009);
  const blaze = glow(0.44, 0.34, 0xff8a34);
  blaze.position.set(0, 0.02, 0.016);
  const spill = glow(1.9, 1.5, 0xff8434);
  rising.add(dome, tinSide, blaze);
  scene.add(rising, flat(spill, OVEN.x, 0.006, -0.95));

  // --- on the stand ---
  const stand = scene.getObjectByName('cakestand')!;
  const cover = scene.getObjectByName('cakedome')!;
  const cake = new THREE.Group();
  const sponge = warm(0xb97a3c, 0.07, 0.95);
  const cream = warm(0xf6ecd8, 0.1, 0.55);
  const berry = warm(0xa8232f, 0.14, 0.28);
  cake.add(
    lathe([[0, 0], [0.104, 0], [0.108, 0.005], [0.108, 0.034], [0.104, 0.039], [0, 0.039]], sponge),
    lathe([[0, 0.037], [0.106, 0.037], [0.112, 0.043], [0.107, 0.05], [0, 0.05]], cream),
    lathe([[0, 0.048], [0.104, 0.048], [0.108, 0.053], [0.107, 0.082], [0.1, 0.088], [0, 0.088]], sponge),
    lathe([[0.108, 0.074], [0.112, 0.082], [0.108, 0.094], [0.096, 0.1], [0, 0.1]], cream),
  );
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const drip = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, 0.004 + ((i * 5) % 4) * 0.006, 6, 14), cream);
    drip.position.set(Math.cos(a) * 0.107, 0.084 - ((i * 5) % 4) * 0.003, Math.sin(a) * 0.107);
    cake.add(drip);
  }
  // What the arm draws, right across the top: first the pattern to follow, in the end only the icing.
  const icing = new THREE.Mesh(new THREE.CircleGeometry(0.1, 64), new THREE.MeshStandardMaterial({ map: cakeTop, roughness: 0.45 }));
  cake.add(flat(icing, 0, 0.1008, 0));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const dollop = lathe([[0.014, 0], [0.014, 0.005], [0.009, 0.011], [0.004, 0.015], [0, 0.018]], cream);
    dollop.position.set(Math.cos(a) * 0.108, 0.093, Math.sin(a) * 0.108);
    const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 18, 14), berry);
    fruit.position.set(Math.cos(a) * 0.108, 0.113, Math.sin(a) * 0.108);
    cake.add(dollop, fruit);
  }
  // Round the edge, so that the drawing stays clear.
  const candles = makeCandles(time, 0.084);
  candles.group.position.y = 0.098;
  candles.group.visible = false;
  cake.add(candles.group);
  cake.position.y = 0.097;
  cake.visible = false;
  stand.add(cake);
  const shine = glow(0.7, 0.6, 0xffb765);
  shine.position.set(CAKE.x, CAKE.y + 0.24, -1.93);
  scene.add(shine);
  const home = stand.position.clone();

  // The candles, laid ready beside it.
  const candleHome = new THREE.Group();
  candleHome.position.set(0.765, 0.935, -1.59); // on the plate
  candleHome.visible = false;
  scene.add(candleHome);

  let placed = first.ending.won;
  const cakeHit = addTarget(CAKE.clone().add(vec(0, 0.2, 0.02)), [0.3, 0.3, 0.31], () => (placed ? HOLD_BLOW : 'Put the candles on'), () => {
    if (placed) return hold();
    if (holding() !== 'candles' || !state.ending.lit) return;
    setDown();
    placed = true;
    audio.play('paper_put', { position: CAKE, gain: 0.7, rate: 1.3 });
  });
  const cakeSpot = addSpot(CAKE.clone().add(vec(0, 0.17, 0)), 0.46, 0.42, 'south', 0.16);
  let flame = first.ending.won ? 0 : 1;
  let served = first.oven.baking ? 1 : 0;
  const reach = () => {
    cakeSpot.off = !out();
    live(cakeHit, ready() && state.ending.lit && !state.ending.won && state.items.candles === 'kitchen' && (placed || holding() === 'candles'));
  };
  return {
    ready,
    /** The cake stands on the worktop, waiting to be iced. */
    out,
    candleHome,
    view: () => ({ placed }),
    setView(v: Record<string, unknown>) {
      placed = state.ending.won || (v.placed === true && state.ending.lit);
      reach();
    },
    apply(next: GameState, initial: boolean) {
      const last = state;
      state = next;
      if (initial) {
        baked = next.oven.baking ? Infinity : 0;
        placed = next.ending.won;
        served = next.oven.baking ? 1 : 0;
        rang = next.oven.baking;
      } else if (next.ending.won && !last.ending.won) {
        placed = true;
        wispAt = time.value + 0.25;
        window.setTimeout(celebrate, 600);
      }
      // Carried off again: they are not on the cake any more.
      if (next.items.candles === 'living' && !next.ending.won) placed = false;
      reach();
    },
    update(dt: number, now: number) {
      if (state.oven.baking && baked < RISE) {
        baked += dt;
      }
      if (out() && !rang) {
        rang = true;
        audio.play('fuse_reset', { position: OVEN, gain: 0.6, rate: 1.7 });
        wispAt = now;
      }
      const inside = state.oven.baking && !out();
      const up = THREE.MathUtils.smoothstep(baked, 0.5, RISE - 0.5);
      rising.visible = inside;
      dome.scale.y = 0.16 + up * 0.95;
      const heat = inside ? 0.35 + 0.35 * up + 0.05 * Math.sin(now * 3) : 0;
      (blaze.material as THREE.MeshBasicMaterial).opacity = heat;
      const floor = spill.material as THREE.MeshBasicMaterial;
      floor.opacity = damp(floor.opacity, heat * 0.55, 2, dt);
      served = damp(served, out() ? 1 : 0, 3, dt);
      stand.position.lerpVectors(home, CAKE, served > 0.5 ? 1 : 0);
      stand.scale.setScalar(served > 0.5 ? 1 : 0.86);
      cover.visible = served <= 0.5;
      cake.visible = served > 0.5;
      cake.scale.setScalar(THREE.MathUtils.clamp(served * 2 - 1, 0.01, 1));
      candleHome.visible = ready();
      candles.group.visible = placed;
      const want = state.ending.won || !state.ending.lit ? 0 : 1 - blowing() * 0.45 - (blowing() ? 0.12 * Math.sin(now * 31) : 0);
      flame = damp(flame, want, state.ending.won ? 14 : 9, dt);
      candles.burn(flame);
      (shine.material as THREE.MeshBasicMaterial).opacity = placed ? 0.3 * flame : 0;
      common(now);
      reach();
    },
  };
}
