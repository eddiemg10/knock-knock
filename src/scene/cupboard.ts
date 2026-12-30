import * as THREE from 'three';
import type { Cup, CupsState, Dry, GameState, Intent } from '../core/types';
import { CAKES } from '../puzzles/photos';
import { CUPS, DRY, MAX_SCOOPS } from '../puzzles/cups';
import type { CabinAudio } from './audio';
import { cakeShape, dryGoods, glaze, type Crockery } from './ink';
import { ingredients } from './ingredients';
import { flat } from './level';
import { roseSaucer } from './rosecup';
import type { LampLight } from './materials';
import { POWDER, picture } from './pictures';
import { box, frame, lit, oakFrom, planed, rod, rounded, shadow, texture, warm, type AddTarget, type Facing, type Spot } from './opening';

/**
 * The kitchen's glass cupboard over its four spice drawers, each with a picture card to turn, and
 * what is in it: granny's cups, to measure into the bowls on the worktop underneath.
 */
interface Deps {
  /** A line of the player's own thoughts. */
  say(text: string): void;
  scene: THREE.Scene;
  room: THREE.Object3D;
  audio: CabinAudio;
  puff: THREE.Texture;
  lamplight: LampLight;
  addTarget: AddTarget;
  addSpot(at: THREE.Vector3, w: number, h: number, facing: Facing, rise?: number): Spot;
  onIntent(intent: Intent): void;
}
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const W = 0.84;
const H = 0.385;
const D = 0.215;
/** Clear of the fridge, and the clock hangs above it. */
const AT = vec(1.02, 1.375, -1.998);
/** The band of drawers under the doors. */
const RAIL = 0.108;
const DOOR = { h: H - RAIL - 0.006, y: RAIL + 0.004, rail: 0.032 };
const CARD = 0.068;
/** What the player thinks when something cannot be done. It never says which bowl is wrong. */
const THOUGHTS = {
  nothing: 'Nothing to mix yet.',
  missing: "Something's still missing.",
  wrong: "Hmm, that doesn't seem right.",
  right: 'Oh, that smells good.',
  hand: "I'd need a cup for that.",
  again: 'I can use the same cup as often as I like.',
  full: "It won't take any more.",
  rose: "Cracked right through. It won't hold a thing.",
} as const;
const TOP = 0.902;
const BOWL: Record<Dry, THREE.Vector3> = { flour: vec(0.82, TOP, -1.545), sugar: vec(0.98, TOP, -1.545), milk: vec(1.14, TOP, -1.545) };
const MIXING = vec(1.345, TOP, -1.6);

const lathe = (points: [number, number][], m: THREE.Material, from = 0, sweep = Math.PI * 2) =>
  new THREE.Mesh(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 48, from, sweep), m);

/** A bowl looks full after two scoops, and only creeps up after that. */
const heaped = (scoops: number) => (scoops <= 2 ? scoops : 2 + (scoops - 2) * 0.1);

export function createCupboard({ scene, room, audio, puff, lamplight, addTarget, addSpot, onIntent, say }: Deps, first: GameState) {
  const brass = warm(0xa07a45, 0.008, 0.36, 0.85);
  const green = warm(0x3a5145, 0.012, 0.5);
  const inside = warm(0xc9b795, 0.012, 0.85);
  const china = warm(0x59625a, 0.012, 0.4);
  const live = (hit: THREE.Object3D, on: boolean) => hit.layers.set(on ? 0 : 1);
  let state = first;

  // --- the carcass ---
  const body = new THREE.Group();
  body.position.copy(AT);
  scene.add(body);
  const oak = oakFrom(room);
  body.add(
    planed(rounded(W + 0.034, 0.022, D + 0.03, 0.005, oak, 0, H + 0.01, D / 2 + 0.004)),
    box(W, 0.016, D, green, 0, 0.008, D / 2),
    box(0.018, H, D, green, -W / 2 + 0.009, H / 2, D / 2),
    box(0.018, H, D, green, W / 2 - 0.009, H / 2, D / 2),
    box(W - 0.03, H - 0.01, 0.006, inside, 0, H / 2, 0.018),
    box(W - 0.03, 0.028, D - 0.03, inside, 0, RAIL + 0.014, D / 2 - 0.012),
    box(W - 0.03, 0.014, D - 0.02, inside, 0, RAIL - 0.004, D / 2 - 0.006),
  );
  const cast = shadow(W, H, 0.05, 0.55);
  cast.position.set(0.012, H / 2 - 0.045, 0.002);
  body.add(cast);
  const wheelsSpot = addSpot(AT.clone().add(vec(0, H / 2, D)), W + 0.04, H + 0.06, 'south');
  // Far enough back to see both the cups and the bowls.
  const work = addSpot(vec(1.05, 1.25, -1.7), 0.98, 1.04, 'south', 0.12);
  work.off = true;

  // --- four drawers, each with a picture card in its holder, and two glass doors ---
  const strip = texture(256, 1536, (c) => {
    CAKES.forEach((cake, i) => {
      c.fillStyle = '#efe4c8';
      c.fillRect(0, i * 256, 256, 256);
      c.fillStyle = 'rgba(120,80,30,.35)';
      c.fillRect(0, i * 256, 256, 3);
      cakeShape(c, cake, 128, i * 256 + 226, 190);
    });
  });
  const wheels: { map: THREE.Texture; at: number; to: number; hit: THREE.Object3D }[] = [];
  const turned = (points: [number, number][]) => {
    const m = lathe(points, brass);
    m.rotation.x = Math.PI / 2;
    return m;
  };
  first.photos.puzzle.wheels.forEach((year, index) => {
    const x = (index - 1.5) * (W / 4);
    body.add(rounded(W / 4 - 0.004, RAIL - 0.004, 0.02, 0.002, green, x, RAIL / 2, D + 0.0005));
    const map = strip.clone();
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(1, 1 / CAKES.length);
    map.needsUpdate = true;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(CARD, CARD), lit(map, 0.015, 0.75));
    face.position.set(x - 0.042, RAIL / 2, D + 0.0112);
    const holder = new THREE.Mesh(frame(CARD + 0.006, CARD + 0.006, 0.005, 0.004, 0.003), brass);
    holder.position.set(x - 0.042, RAIL / 2, D + 0.0105);
    const painted = texture(300, 130, (c) => {
      c.fillStyle = 'rgba(226,214,191,.95)';
      c.font = '600 92px Georgia, serif';
      c.textAlign = 'center';
      c.fillText(String(year), 150, 96);
    });
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.062, 0.0269), Object.assign(lit(painted, 0.015, 0.6), { transparent: true }));
    label.position.set(x + 0.05, 0.078, D + 0.0112);
    const pull = turned([[0.005, 0], [0.005, 0.008], [0.01, 0.013], [0.01, 0.017], [0, 0.02]]);
    pull.position.set(x + 0.05, 0.036, D + 0.01);
    body.add(face, holder, label, pull);
    const at = AT.clone().add(vec(x, RAIL / 2, D + 0.02));
    wheels[index] = { map, at: first.photos.wheels[index]!, to: first.photos.wheels[index]!, hit: addTarget(at, [W / 4 - 0.006, RAIL + 0.002, 0.05], '', () => onIntent({ type: 'cupboard/turn', index })) };
  });
  const pane = new THREE.MeshStandardMaterial({ color: 0xdfe8f0, roughness: 0.05, transparent: true, opacity: 0.1, depthWrite: false });
  pane.envMapIntensity = 2.5;
  const doors = [-1, 1].map((side) => {
    const door = new THREE.Group();
    door.position.set((side * W) / 2, DOOR.y, D);
    const w = W / 2 - 0.003;
    const middle = (-side * w) / 2;
    const { h, rail } = DOOR;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w - 2 * rail, h - 2 * rail), pane);
    glass.position.set(middle, h / 2, 0.012);
    const pull = turned([[0.006, 0], [0.006, 0.01], [0.013, 0.016], [0.014, 0.021], [0.009, 0.026], [0, 0.027]]);
    pull.position.set(middle - (side * w) / 2 + (side * rail) / 2, 0.05, 0.021);
    door.add(
      rounded(rail, h, 0.021, 0.002, green, middle - w / 2 + rail / 2, h / 2, 0.0105),
      rounded(rail, h, 0.021, 0.002, green, middle + w / 2 - rail / 2, h / 2, 0.0105),
      rounded(w - 2 * rail, rail, 0.0205, 0.002, green, middle, rail / 2, 0.0105),
      rounded(w - 2 * rail, rail, 0.0205, 0.002, green, middle, h - rail / 2, 0.0105),
      rounded(0.012, h - 2 * rail, 0.012, 0.002, green, middle, h / 2, 0.0105),
      glass,
      pull,
    );
    body.add(door);
    return { door, side };
  });
  const catchPart = new THREE.Group();
  catchPart.position.set(0, DOOR.y + 0.14, D + 0.024);
  catchPart.scale.setScalar(0.75);
  const knob = rod(0.016, 0.018, 0.012, brass);
  knob.rotation.x = Math.PI / 2;
  catchPart.add(knob, rounded(0.013, 0.062, 0.009, 0.004, brass, 0, 0, 0.009));
  body.add(catchPart);
  const catchHit = addTarget(AT.clone().add(vec(0, DOOR.y + 0.11, D + 0.03)), [0.09, 0.2, 0.052], 'Try the catch', () => onIntent({ type: 'cupboard/try' }));

  // --- the cups ---
  const cups = {} as Record<Cup, { model: THREE.Group; home: THREE.Vector3; hit: THREE.Object3D }>;
  const makeCup = (which: Crockery) => {
    const map = texture(512, 128, (c) => {
      glaze(c, which, 0, 0, 512, 128, 12);
    });
    const skin = which === 'gold' ? warm(0xd3a637, 0.015, 0.28, 0.75) : lit(map, 0.015, 0.3);
    skin.side = THREE.DoubleSide;
    const profile: [number, number][] = [[0.021, 0], [0.024, 0.004], [0.034, 0.02], [0.041, 0.045], [0.044, 0.07]];
    const cup = new THREE.Group();
    cup.add(lathe(profile, skin));
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.024, 32), skin);
    cup.add(flat(bottom, 0, 0.004, 0));
    const ear = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.0042, 10, 28, Math.PI * 1.15), skin);
    ear.rotation.z = -Math.PI * 0.6;
    ear.position.set(0.044, 0.042, 0);
    cup.add(ear);
    cup.add(flat(shadow(0.05, 0.05, 0.01, 0.5), 0, 0.0008, 0));
    return cup;
  };
  CUPS.forEach((which, i) => {
    const model = makeCup(which);
    const home = vec([-0.335, -0.225, -0.105, 0.315][i]!, RAIL + 0.03, 0.12);
    model.position.copy(home);
    model.rotation.y = -0.5;
    body.add(model);
    const hit = addTarget(AT.clone().add(home).add(vec(0, 0.045, 0.02)), [0.109, 0.112, 0.12], '', () => {
      chosen = chosen === which ? null : which;
      audio.play('hover', { position: AT, gain: 2.4, rate: 0.7 });
    });
    cups[which] = { model, home, hit };
  });
  const saucer = roseSaucer();
  saucer.position.set(0.13, RAIL + 0.03, 0.1);
  body.add(saucer);
  // Where the rose key hangs, for level.ts to fill.
  const keyHook = new THREE.Group();
  keyHook.position.set(0.235, 0.27, 0.06);
  keyHook.add(rod(0.0022, 0.0022, 0.03, brass, 0, 0.055, 0));
  body.add(keyHook);
  body.updateMatrixWorld(true);
  lamplight(body);

  // --- the bowls, cleared away when the cake is in ---
  const table = new THREE.Group();
  scene.add(table);
  let chosen: Cup | null = null;
  /** `tally` shows the cups that went in, small, above the bowl: while it is pointed at and for a moment after a change. */
  const bowls = {} as Record<Dry, { heap: THREE.Mesh; level: number; hit: THREE.Object3D; tally: THREE.Group; shows: number }>;
  const TALLY = 0.3;
  const count = (dry: Dry, list: readonly Cup[]) => {
    const { tally } = bowls[dry];
    tally.clear();
    if (!list.length) return;
    tally.add(
      ...list.map((cup, i) => {
        const small = cups[cup].model.clone();
        small.rotation.set(0, -0.5, 0);
        small.scale.setScalar(TALLY);
        small.position.set((i - (list.length - 1) / 2) * 0.034, 0, 0);
        return small;
      }),
    );
  };
  /** What lies in the small bowls. The same three surfaces as in the mixing bowl and in Grandma's photos. */
  const surface = (dry: Dry, roughness: number) => {
    const { map } = picture(512, 512, POWDER[dry]);
    return new THREE.MeshStandardMaterial({ map, roughness, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.03 });
  };
  const SURFACE: Record<Dry, THREE.Material> = { flour: surface('flour', 1), sugar: surface('sugar', 0.3), milk: surface('milk', 0.1) };
  /** What it is poured from, just behind its bowl. */
  const glass = new THREE.MeshStandardMaterial({ color: 0xe6eef0, roughness: 0.06, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  glass.envMapIntensity = 2;
  const jarOf = (dry: Dry) => {
    const g = new THREE.Group();
    g.name = `ingredient-${dry}`;
    g.position.copy(BOWL[dry]).add(vec(-0.03, 0, -0.175));
    let r = 0.052;
    let middle = 0.062;
    if (dry === 'milk') {
      r = 0.037;
      middle = 0.05;
      g.add(
        lathe([[0, 0.004], [0.034, 0.004], [0.034, 0.1], [0.03, 0.118], [0, 0.118]], warm(0xfbf6ea, 0.01, 0.3)),
        lathe([[0, 0], [0.036, 0], [0.037, 0.004], [0.037, 0.105], [0.019, 0.142], [0.018, 0.168], [0.021, 0.172]], glass),
        rod(0.02, 0.02, 0.006, warm(0x6b7f86, 0.01, 0.4), 0, 0.173, 0),
      );
    } else {
      const h = dry === 'flour' ? 0.138 : 0.1575;
      g.add(
        lathe([[0, 0.004], [r - 0.004, 0.004], [r - 0.004, h * 0.72], [r * 0.5, h * 0.76], [0, h * 0.79]], warm(dry === 'flour' ? 0xf0e5cf : 0xfffdf8, 0.01, 0.95)),
        lathe([[0, 0], [r - 0.002, 0], [r, 0.005], [r, h - 0.012], [r * 0.9, h]], glass),
        rod(r * 0.9, r * 0.86, 0.022, warm(0xb48a5c, 0.01, 0.9), 0, h + 0.006, 0),
      );
    }
    const paperLabel = texture(192, 192, (c) => {
      c.fillStyle = '#efe4c8';
      c.fillRect(0, 0, 192, 192);
      dryGoods(c, dry, 96, 172, 150);
    });
    const turn = 0.05 / r;
    const label = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.0008, r + 0.0008, 0.05, 24, 1, true, -turn / 2, turn), lit(paperLabel, 0.015));
    label.position.y = middle;
    g.add(label, flat(shadow(0.08, 0.08, 0.018, 0.6), 0.004, 0.001, 0.006));
    return g;
  };
  for (const dry of DRY) {
    const g = new THREE.Group();
    g.name = `measured-${dry}`; // the mixing puzzle looks for it
    g.position.copy(BOWL[dry]);
    g.add(lathe([[0, 0.004], [0.03, 0.004], [0.033, 0], [0.037, 0.005], [0.06, 0.03], [0.072, 0.062], [0.069, 0.063], [0.057, 0.034], [0.033, 0.01], [0, 0.009]], china), flat(shadow(0.09, 0.09, 0.018, 0.55), 0, 0.001, 0));
    const heap = lathe(dry === 'milk' ? [[0.067, 0], [0, 0.0005]] : [[0.066, 0], [0.04, 0.012], [0.015, 0.021], [0, 0.023]], SURFACE[dry]);
    // Looked at from above, like the mixing bowl.
    const [on, uv] = [heap.geometry.getAttribute('position'), heap.geometry.getAttribute('uv')];
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + on.getX(i) / 0.136, 0.5 - on.getZ(i) / 0.136);
    heap.visible = false;
    table.add(g, jarOf(dry));
    g.add(heap);
    const hit = addTarget(BOWL[dry].clone().add(vec(0, 0.045, 0.02)), [0.152, 0.1, 0.17], () => (chosen ? 'Pour it in' : 'Take a scoop back'), () => {
      if (chosen && state.cups.bowls[dry].length < MAX_SCOOPS) {
        onIntent({ type: 'cups/scoop', into: dry, cup: chosen });
        pour = { from: chosen, into: dry, t: 0 };
        if (DRY.every((each) => !state.cups.bowls[each].length)) say(THOUGHTS.again);
        chosen = null;
      } else if (chosen) say(THOUGHTS.full);
      else if (state.cups.bowls[dry].length) onIntent({ type: 'cups/back', from: dry });
      else say(THOUGHTS.hand);
    });
    const tally = new THREE.Group();
    tally.position.copy(BOWL[dry]).add(vec(0, 0.115, 0));
    table.add(tally);
    bowls[dry] = { heap, level: 0, hit, tally, shows: 0 };
  }
  let pour: { from: Cup; into: Dry; t: number } | null = null;
  /** A scoop on its way back: its cup dips into the bowl and goes home. */
  let back: { cup: Cup; from: Dry; t: number } | null = null;

  // --- the mixing bowl: everything goes in at once, or not at all ---
  const big = new THREE.Group();
  big.position.copy(MIXING);
  big.name = 'mixingbowl';
  big.scale.setScalar(1.3);
  big.add(lathe([[0, 0.005], [0.036, 0.005], [0.04, 0], [0.045, 0.006], [0.074, 0.04], [0.09, 0.085], [0.093, 0.085], [0.09, 0.092], [0.085, 0.088], [0.07, 0.044], [0.04, 0.012], [0, 0.011]], warm(0xece6da, 0.012, 0.3)), flat(shadow(0.12, 0.12, 0.022, 0.55), 0, 0.001, 0));
  const spoon = new THREE.Group();
  const wood = warm(0xb98d5a, 0.012, 0.7);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.018, 24, 16), wood);
  head.scale.set(1, 1.35, 0.35);
  spoon.add(rod(0.0045, 0.0055, 0.17, wood, 0, 0.1, 0), head);
  spoon.position.set(0.02, 0.035, 0);
  spoon.rotation.z = -0.62;
  big.add(spoon);
  table.add(big, ingredients());
  lamplight(table);
  const bigHit = addTarget(MIXING.clone().add(vec(0, 0.07, 0)), [0.24, 0.16, 0.22], 'Mix them together', () => {
    const filled = DRY.filter((dry) => state.cups.bowls[dry].length > 0).length;
    if (filled === DRY.length) onIntent({ type: 'cups/try' });
    else {
      audio.play('switch_off', { position: MIXING, gain: 0.4, rate: 1.6 });
      say(filled ? THOUGHTS.missing : THOUGHTS.nothing);
    }
    stir = 1;
  });
  let stir = 0;
  /** After a wrong try, until the bowls change again. */
  let visited = false;
  const roseHit = addTarget(AT.clone().add(vec(-0.27, 0.235, 0.09)), [0.14, 0.1, 0.13], 'Look at it', () => say(THOUGHTS.rose));

  // --- a wrong try: a puff of flour, and somebody small walks through it ---
  const cloud = Array.from({ length: 9 }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, opacity: 0, color: 0xf3ead9 }));
    scene.add(s);
    return { s, a: (i / 9) * Math.PI * 2 };
  });
  let burst = 0;
  const paw = new THREE.Mesh(
    new THREE.PlaneGeometry(0.2, 0.2),
    new THREE.MeshBasicMaterial({
      map: texture(256, 256, (c) => {
        const print = (x: number, y: number, k: number) => {
          c.beginPath();
          c.ellipse(x, y + 8 * k, 17 * k, 14 * k, 0, 0, 7);
          for (const [dx, dy] of [[-18, -10], [-7, -20], [7, -20], [18, -10]] as const) {
            c.moveTo(x + dx * k + 6 * k, y + dy * k);
            c.ellipse(x + dx * k, y + dy * k, 6 * k, 8 * k, 0, 0, 7);
          }
          c.fill();
        };
        c.fillStyle = '#fff';
        print(74, 190, 1.3);
        print(150, 128, 1.3);
        print(196, 56, 1.3);
      }),
      transparent: true, opacity: 0, color: 0xd9d0c0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    }),
  );
  scene.add(flat(paw, 1.24, TOP + 0.002, -1.4, -0.5));

  let openAt = first.photos.open ? 1 : 0;
  let rattle = 0;

  const reach = () => {
    const { photos, cups: c, card } = state;
    for (const w of wheels) live(w.hit, card.revealed && !photos.open);
    live(catchHit, card.revealed && !photos.open);
    const measuring = photos.open && !c.solved;
    for (const cup of CUPS) live(cups[cup].hit, measuring && openAt > 0.6);
    for (const dry of DRY) live(bowls[dry].hit, measuring);
    live(bigHit, measuring);
    live(roseHit, measuring && openAt > 0.6);
    work.off = !measuring;
    wheelsSpot.off = measuring;
  };

  return {
    view: () => ({ cup: chosen }),
    setView(v: Record<string, unknown>) {
      chosen = CUPS.find((cup) => cup === v.cup) ?? null;
    },
    keyHook,
    apply(next: GameState, initial: boolean) {
      const last = initial ? null : state;
      state = next;
      wheels.forEach((w, i) => {
        const steps = (((next.photos.wheels[i]! - Math.round(w.to)) % CAKES.length) + CAKES.length) % CAKES.length;
        w.to += steps;
        if (!last) w.at = w.to;
        else if (steps) audio.play('switch_on', { position: AT, gain: 0.35, rate: 1.5 });
      });
      if (!last) {
        openAt = next.photos.open ? 1 : 0;
      } else {
        if (next.photos.open && !last.photos.open) audio.play('solved');
        else if (next.photos.tries > last.photos.tries) {
          rattle = 1;
          audio.play('switch_off', { position: AT, gain: 0.7, rate: 0.8 });
        }
        for (const dry of DRY) if (next.cups.bowls[dry].length !== last.cups.bowls[dry].length) {
          bowls[dry].shows = 2.2;
          visited = false;
          if (next.cups.bowls[dry].length < last.cups.bowls[dry].length) back = { cup: last.cups.bowls[dry].at(-1)!, from: dry, t: 0 };
        }
        const scoops = (s: CupsState) => DRY.reduce((n, dry) => n + s.bowls[dry].length, 0);
        if (next.cups.solved && !last.cups.solved) {
          audio.play('solved');
          say(THOUGHTS.right);
          stir = 1;
        } else if (next.cups.tries > last.cups.tries) {
          burst = 1;
          stir = 1;
          visited = true;
          say(THOUGHTS.wrong);
          audio.play('paper_put', { position: MIXING, gain: 1.4, rate: 0.6 });
        } else if (scoops(next.cups) > scoops(last.cups)) audio.play('paper_pick', { position: BOWL.sugar, gain: 0.7, rate: 1.5 });
        else if (scoops(next.cups) < scoops(last.cups)) audio.play('paper_put', { position: BOWL.sugar, rate: 0.8 });
      }
      for (const dry of DRY) if (bowls[dry].tally.children.length !== next.cups.bowls[dry].length || !last) count(dry, next.cups.bowls[dry]);
      if (next.cups.solved) chosen = null;
      table.visible = !next.oven.baking;
      reach();
    },
    update(dt: number, now: number) {
      const to = THREE.MathUtils.damp;
      openAt = to(openAt, state.photos.open ? 1 : 0, 3, dt);
      rattle = Math.max(0, rattle - dt * 2.6);
      for (const { door, side } of doors) door.rotation.y = side * (Math.PI / 2) * openAt + Math.sin(now * 48) * 0.008 * rattle;
      catchPart.visible = openAt < 0.02;
      catchPart.rotation.z = Math.sin(Math.min(1, rattle * 1.6) * Math.PI) * 0.5;
      for (const w of wheels) {
        w.at = to(w.at, w.to, 13, dt);
        w.map.offset.y = 1 - ((w.at % CAKES.length) + 1) / CAKES.length;
      }
      if (pour) {
        pour.t += dt * 1.15;
        if (pour.t >= 1) pour = null;
      }
      if (back) {
        back.t += dt * 1.6;
        if (back.t >= 1) back = null;
      }
      for (const which of CUPS) {
        const { model, home } = cups[which];
        const goal = home.clone();
        let tip = 0;
        if (pour?.from === which) {
          goal.copy(BOWL[pour.into]).sub(AT).add(vec(-0.05, 0.13, 0.02));
          tip = -1.9 * Math.min(1, Math.max(0, pour.t * 2.4 - 0.7)) * (pour.t > 0.85 ? (1 - pour.t) / 0.15 : 1);
        } else if (back?.cup === which) {
          goal.copy(BOWL[back.from]).sub(AT).add(vec(-0.03, 0.09, 0.02));
          tip = -1.1 * Math.max(0, 1 - back.t * 1.6);
        } else if (chosen === which) goal.add(vec(0, 0.012 + Math.sin(now * 2.4) * 0.004, 0.27));
        model.position.set(to(model.position.x, goal.x, 9, dt), to(model.position.y, goal.y, 9, dt), to(model.position.z, goal.z, 9, dt));
        model.rotation.z = to(model.rotation.z, tip, 12, dt);
      }
      for (const dry of DRY) {
        const b = bowls[dry];
        b.level = to(b.level, state.mixing.solved || state.mixing.bowl.includes(dry) ? 0 : heaped(state.cups.bowls[dry].length), 4, dt);
        b.heap.visible = b.level > 0.03;
        b.shows = b.hit.userData.pointed ? Math.max(b.shows, 0.4) : Math.max(0, b.shows - dt);
        const size = to(b.tally.scale.x, b.shows > 0 && !state.cups.solved ? 1 : 0.001, 12, dt);
        b.tally.scale.setScalar(size);
        b.tally.visible = size > 0.02;
        const r = 0.62 + b.level * 0.18;
        b.heap.scale.set(r, dry === 'milk' ? 1 : 0.5 + b.level * 0.4, r);
        b.heap.position.y = 0.014 + b.level * 0.019;
      }
      stir = Math.max(0, stir - dt * 0.7);
      spoon.rotation.y = stir > 0 ? Math.sin(stir * 14) * 0.7 * Math.min(1, stir * 3) : 0;
      burst = Math.max(0, burst - dt * 0.55);
      for (const { s, a } of cloud) {
        const t = 1 - burst;
        s.position.set(MIXING.x + Math.cos(a) * 0.2 * t, MIXING.y + 0.1 + t * (0.18 + 0.05 * Math.sin(a * 3)), MIXING.z + Math.sin(a) * 0.14 * t);
        s.scale.setScalar(0.1 + t * 0.3);
        s.material.opacity = burst > 0 ? 0.5 * burst : 0;
      }
      const print = paw.material as THREE.MeshBasicMaterial;
      // Turns up as the flour settles, and is wiped away by the next scoop.
      const shown = visited && !state.cups.solved && burst < 0.5;
      print.opacity = to(print.opacity, shown ? 0.6 : 0, 3, dt);
      reach();
    },
  };
}
